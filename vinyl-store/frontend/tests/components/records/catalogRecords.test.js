// Regression tests for live catalogue, filtering, and cart behavior.
import assert from "node:assert/strict";
import { afterEach, describe, expect, test, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import CatalogRecords, { CatalogCard } from "../../../src/components/records/catalogRecords.jsx";
import Shop from "../../../src/pages/shop.jsx";
import { addToGuestCart, getGuestCart, resetGuestCartForTests } from "../../../src/utils/guestCart.js";
import { saveAuthSession } from "../../../src/utils/authSession.js";


const product = {
  id: 17,
  name: "Test Record",
  category: { name: "Vinyl" },
  genre: { name: "Jazz" },
  artist: { name: "Test Artist" },
  price: 100,
  quantity: 3,
};

afterEach(() => {
  cleanup();
  resetGuestCartForTests();
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe("catalogue cart behavior", () => {
  test("real API products retain an enabled button and can be added to the guest cart", () => {
    render(React.createElement(CatalogCard, { product }));
    fireEvent.click(screen.getByRole("button", { name: "Add to Cart" }));
    assert.deepEqual(getGuestCart(), [{ productId: 17, quantity: 1 }]);
  });

  test("product cards display the average rating returned by the API", () => {
    const ratedProduct = {
      ...product,
      averageRating: 4.2,
      ratingCount: 8,
    };

    const card = renderToStaticMarkup(
      React.createElement(CatalogCard, {
        product: ratedProduct,
      })
    );

    assert.match(card, /4\.2 \/ 5 \(8 ratings\)/);
    assert.match(card, /Average rating 4\.2 out of 5, from 8 ratings/);
  });

  test("signed-in catalog additions use the account cart and report its returned quantity", async () => {
    saveAuthSession({
      token: "customer-token",
      user: { id: 8, role: "CUSTOMER" },
    });
    const cartItem = {
      productId: product.id,
      name: product.name,
      artist: "Test Artist",
      imageUrl: null,
      price: product.price,
      quantity: 1,
      stock: product.quantity,
      lineTotal: product.price,
    };

    let itemAdded = false;

    const fetchMock = vi.fn(async (url, options = {}) => {
      const method = options.method || "GET";

      if (url === "/api/wishlist" && method === "GET") {
        return {
          ok: true,
          status: 200,
          json: async () => ({ items: [] }),
        };
      }

      if (url === "/api/cart" && method === "GET") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            items: itemAdded ? [cartItem] : [],
            itemCount: itemAdded ? 1 : 0,
            total: itemAdded ? product.price : 0,
          }),
        };
      }

      if (url === "/api/cart/items" && method === "POST") {
        itemAdded = true;

        return {
          ok: true,
          status: 200,
          json: async () => ({
            items: [cartItem],
            itemCount: 1,
            total: product.price,
          }),
        };
      }

      throw new Error(`Unexpected request: ${method} ${url}`);
    });

    vi.stubGlobal("fetch", fetchMock);
    const onCartAdded = vi.fn();
    render(React.createElement(CatalogCard, { product, onCartAdded }));

    const addButton = await screen.findByRole("button", { name: "Add to Cart" });
    await waitFor(() => expect(addButton.disabled).toBe(false));
    fireEvent.click(addButton);

    await waitFor(() => expect(onCartAdded).toHaveBeenCalledWith(cartItem));
    expect(
      fetchMock.mock.calls
        .map(([url]) => url)
        .filter((url) => url.startsWith("/api/cart"))
    ).toEqual([
      "/api/cart",
      "/api/cart/items",
      "/api/cart",
      "/api/cart",
    ]);
    expect(getGuestCart()).toEqual([]);
  });

  test("catalog add button disables when the product stock is already in the cart", () => {
    localStorage.clear();
    resetGuestCartForTests();
    addToGuestCart(product.id, 3, product.quantity);

    const { container } = render(
      React.createElement(CatalogCard, { product }),
    );

    expect(container.querySelector(".catalog-add-button").disabled).toBe(true);
    expect(container.querySelector(".catalog-add-button").textContent).toBe("Stock Limit Reached");
  });

  test.each([0, -2])("out-of-stock products cannot be added to the cart (quantity %s)", (quantity) => {
    render(React.createElement(CatalogCard, { product: { ...product, quantity } }));
    const button = screen.getByRole("button", { name: "Out of Stock" });
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    assert.deepEqual(getGuestCart(), []);
  });
});


describe("catalog wishlist controls", () => {
  test("adds and removes wishlist items through the API and restores saved state", async () => {
    saveAuthSession({
      token: "customer-token",
      user: { id: 8, role: "CUSTOMER" },
    }, true);

    let isSaved = false;

    const fetchMock = vi.fn(async (url, options = {}) => {
      const method = options.method || "GET";

      if (url.startsWith("/api/products")) {
        return {
          ok: true,
          status: 200,
          json: async () => [product],
        };
      }

      if (url === "/api/cart") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            items: [],
            itemCount: 0,
            total: 0,
          }),
        };
      }

      if (url === "/api/wishlist" && method === "GET") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            items: isSaved ? [{ productId: 17 }] : [],
          }),
        };
      }

      if (url === "/api/wishlist/17" && method === "POST") {
        isSaved = true;
        return {
          ok: true,
          status: 201,
          json: async () => ({ productId: 17, added: true }),
        };
      }

      if (url === "/api/wishlist/17" && method === "DELETE") {
        isSaved = false;
        return {
          ok: true,
          status: 200,
          json: async () => ({ productId: 17, removed: true }),
        };
      }

      throw new Error(`Unexpected request: ${method} ${url}`);
    });

    vi.stubGlobal("fetch", fetchMock);

    const { unmount } = render(
      React.createElement(CatalogRecords)
    );

    const addHeart = await screen.findByRole("button", {
      name: "Add Test Record to wishlist",
    });

    await waitFor(() => expect(addHeart.disabled).toBe(false));

    fireEvent.click(addHeart);

    expect(await screen.findByRole("button", {
      name: "Remove Test Record from wishlist",
    })).toBeTruthy();

    expect(fetchMock.mock.calls.some(
      ([url, options]) =>
        url === "/api/wishlist/17" && options.method === "POST"
    )).toBe(true);

    unmount();

    render(React.createElement(CatalogRecords));

    const removeHeart = await screen.findByRole("button", {
      name: "Remove Test Record from wishlist",
    });

    await waitFor(() => expect(removeHeart.disabled).toBe(false));

    fireEvent.click(removeHeart);

    expect(await screen.findByRole("button", {
      name: "Add Test Record to wishlist",
    })).toBeTruthy();

    expect(fetchMock.mock.calls.some(
      ([url, options]) =>
        url === "/api/wishlist/17" && options.method === "DELETE"
    )).toBe(true);

    const wishlistLoads = fetchMock.mock.calls.filter(
      ([url, options]) =>
        url === "/api/wishlist" && (options.method || "GET") === "GET"
    );

    expect(wishlistLoads).toHaveLength(2);
  });
});


describe("catalogRecords stock handling", () => {
  test("keeps a negative-stock search result visible with an out-of-stock label and disabled button", async () => {
    const searchResult = {
      ...product,
      id: 27,
      name: "Searchable Out of Stock Record",
      quantity: -2,
    };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => [searchResult],
    }));

    const { container } = render(
      React.createElement(CatalogRecords, {
        search: "searchable",
        stockStatus: "out-of-stock",
      }),
    );

    await waitFor(() => {
      expect(container.querySelector(".catalog-record")).not.toBeNull();
    });

    expect(container.textContent).toContain("Searchable Out of Stock Record");
    //the disabled button says it is out of stock, there is no second label under the price
    expect(container.querySelector(".catalog-add-button").textContent).toBe("Out of Stock");
    expect(container.querySelector(".catalog-add-button").disabled).toBe(true);
  });
});

test("the New arrivals link opens a named shop view with newest-first sorting", () => {
  const previousUrl = window.location.href;
  window.history.replaceState(null, "", "/shop?sort=newest");
  try {
    const markup = renderToStaticMarkup(React.createElement(Shop));
    expect(markup).toContain("<h1>New Arrivals</h1>");
    expect(markup).toContain('<option value="newest" selected="">Newest</option>');
  } finally {
    window.history.replaceState(null, "", previousUrl);
  }
});

test.each([275.25, 30000])("sets the slider ceiling and default to the most expensive record at %s TRY", async (highestPrice) => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json([
    { ...product, name: "First Record", price: 100 },
    { ...product, id: 18, name: "Most Expensive Record", price: highestPrice },
    { ...product, id: 19, name: "Last Record", price: 200 },
  ])));

  render(React.createElement(Shop));

  const recordLink = await screen.findByRole("link", { name: "View Most Expensive Record" });
  const record = recordLink.closest("article");
  const displayedPrice = new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
  }).format(highestPrice);
  expect(within(record).getByText(displayedPrice)).toBeTruthy();

  const slider = screen.getByRole("slider", { name: /maximum price/i });
  expect(slider.valueAsNumber).toBe(highestPrice);
  expect(Number(slider.max)).toBe(highestPrice);
});

test("shows the most expensive loaded record until the customer lowers the price limit", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json([
    { ...product, name: "Standard Record", price: 100 },
    { ...product, id: 18, name: "Collector's Record", price: "20000.50" },
  ])));

  render(React.createElement(Shop));

  const collectorLink = { name: "View Collector's Record" };
  expect(await screen.findByRole("link", collectorLink)).toBeTruthy();
  const slider = screen.getByRole("slider", { name: /maximum price/i });
  expect(Number(slider.max)).toBe(20000.50);
  expect(Number(slider.value)).toBe(20000.50);

  fireEvent.change(slider, { target: { value: "15000" } });
  expect(screen.queryByRole("link", collectorLink)).toBeNull();
  expect(screen.getByRole("link", { name: "View Standard Record" })).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Clear Filters" }));
  expect(Number(slider.value)).toBe(20000.50);
  expect(screen.getByRole("link", collectorLink)).toBeTruthy();
});

describe("catalog popularity sorting", () => {
  const namesIn = (container) =>
    [...container.querySelectorAll(".catalog-record-info h2")].map((node) => node.textContent);

  test("shows Popularity enabled and omits the unsupported Featured sort", () => {
    const markup = renderToStaticMarkup(React.createElement(Shop));
    const document = new DOMParser().parseFromString(markup, "text/html");
    const popularityOption = document.querySelector(
      '#record-sort option[value="popularity"]',
    );
    const featuredOption = document.querySelector(
      '#record-sort option[value="featured"]',
    );
    const newestOption = document.querySelector(
      '#record-sort option[value="newest"]',
    );

    assert.ok(popularityOption);
    assert.equal(popularityOption.disabled, false);
    assert.equal(featuredOption, null);
    assert.equal(newestOption.selected, true);
  });

  test("requests backend popularity order and switches to and from local sorting", async () => {
    const backendOrder = [
      { ...product, id: 21, name: "Backend First", price: 200 },
      { ...product, id: 22, name: "Backend Second", price: 100 },
    ];
    const unsortedProducts = [
      { ...product, id: 23, name: "Zeta Record", price: 200 },
      { ...product, id: 24, name: "Alpha Record", price: 100 },
    ];
    const fetchMock = vi.fn((url) => Promise.resolve({
      ok: true,
      status: 200,
      json: async () => (
        new URL(url, window.location.origin).searchParams.get("sort") === "popularity"
          ? backendOrder
          : unsortedProducts
      ),
    }));
    vi.stubGlobal("fetch", fetchMock);

    const { container } = render(React.createElement(Shop));
    const sortSelect = container.querySelector("#record-sort");

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(namesIn(container)).toEqual(["Zeta Record", "Alpha Record"]));

    fireEvent.change(sortSelect, { target: { value: "popularity" } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(namesIn(container)).toEqual(["Backend First", "Backend Second"]));
    expect(new URL(fetchMock.mock.calls[1][0], window.location.origin).searchParams.get("sort"))
      .toBe("popularity");

    fireEvent.change(sortSelect, { target: { value: "price-low" } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(namesIn(container)).toEqual(["Alpha Record", "Zeta Record"]));
    expect(new URL(fetchMock.mock.calls[2][0], window.location.origin).searchParams.has("sort"))
      .toBe(false);

    fireEvent.change(sortSelect, { target: { value: "name" } });
    expect(namesIn(container)).toEqual(["Alpha Record", "Zeta Record"]);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    fireEvent.change(sortSelect, { target: { value: "popularity" } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    await waitFor(() => expect(namesIn(container)).toEqual(["Backend First", "Backend Second"]));
    expect(new URL(fetchMock.mock.calls[3][0], window.location.origin).searchParams.get("sort"))
      .toBe("popularity");
  });

  test("ignores an aborted popularity response after a newer local sort request", async () => {
    const stalePopularityProducts = [
      { ...product, id: 31, name: "Stale First", price: 200 },
      { ...product, id: 32, name: "Stale Second", price: 100 },
    ];
    const latestProducts = [
      { ...product, id: 33, name: "Latest Expensive", price: 200 },
      { ...product, id: 34, name: "Latest Cheap", price: 100 },
    ];
    let resolveStaleRequest;
    const fetchMock = vi.fn((url) => {
      if (new URL(url, window.location.origin).searchParams.has("sort")) {
        return new Promise((resolve) => {
          resolveStaleRequest = resolve;
        });
      }

      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => latestProducts,
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container, rerender } = render(
      React.createElement(CatalogRecords, { sort: "popularity" }),
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    rerender(React.createElement(CatalogRecords, { sort: "price-low" }));
    await waitFor(() => expect(namesIn(container)).toEqual(["Latest Cheap", "Latest Expensive"]));

    await act(async () => {
      resolveStaleRequest({
        ok: true,
        status: 200,
        json: async () => stalePopularityProducts,
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(namesIn(container)).toEqual(["Latest Cheap", "Latest Expensive"]);
  });

  test("shows an error without products and retries the same sort after a network failure", async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error("API unavailable"))
      .mockImplementationOnce(async () => Response.json([product]));
    vi.stubGlobal("fetch", fetchMock);

    render(React.createElement(CatalogRecords, { sort: "popularity" }));

    expect((await screen.findByRole("alert")).textContent).toMatch(/could not load records/i);
    expect(screen.queryAllByRole("article")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Add to Cart" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("link", { name: "View Test Record" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/products?sort=popularity",
      "/api/products?sort=popularity",
    ]);
  });
});

test("Shop shows a retry option for an HTTP error and displays only records returned after recovery", async () => {
  const fetchMock = vi.fn()
    .mockImplementationOnce(async () => new Response(null, { status: 503 }))
    .mockImplementationOnce(async () => Response.json([{ ...product, name: "Recovered Record", price: 20000 }]));
  vi.stubGlobal("fetch", fetchMock);
  render(React.createElement(Shop));

  expect((await screen.findByRole("alert")).textContent).toMatch(/could not load records/i);
  expect(screen.queryAllByRole("article")).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));

  expect(await screen.findByRole("link", { name: "View Recovered Record" })).toBeTruthy();
  expect(screen.getAllByRole("article")).toHaveLength(1);
  expect(screen.getByRole("slider", { name: /maximum price/i }).valueAsNumber).toBe(20000);
});

test("Shop lets shoppers retry again if the catalogue is still unavailable", async () => {
  const fetchMock = vi.fn()
    .mockImplementationOnce(async () => new Response(null, { status: 503 }))
    .mockImplementationOnce(async () => new Response(null, { status: 503 }))
    .mockImplementationOnce(async () => Response.json([{ ...product, name: "Live Record" }]));
  vi.stubGlobal("fetch", fetchMock);
  render(React.createElement(Shop));

  for (let attempt = 0; attempt < 2; attempt++) {
    expect((await screen.findByRole("alert")).textContent).toMatch(/could not load records/i);
    expect(screen.queryAllByRole("article")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Add to Cart" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  }

  expect(await screen.findByRole("link", { name: "View Live Record" })).toBeTruthy();
  expect(screen.getAllByRole("article")).toHaveLength(1);
  expect(screen.queryByRole("alert")).toBeNull();
});
