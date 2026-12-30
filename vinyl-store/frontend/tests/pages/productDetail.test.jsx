// Tests for the product detail page (VS-08/09/10): all fields render and stock is visible.
import { afterEach, describe, expect, test, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  cleanup,
  fireEvent,
  render as renderComponent,
  screen,
  waitFor,
} from "@testing-library/react";
import { ProductDetails } from "../../src/pages/productDetail.jsx";
import { getFromOrder } from "../../src/utils/fromOrder.js";
import { displayValue, formatPrice, stockLabel } from "../../src/utils/productFormat.js";
import {
  addToGuestCart,
  getGuestCart,
  resetGuestCartForTests,
} from "../../src/utils/guestCart.js";
import { saveAuthSession } from "../../src/utils/authSession.js";

afterEach(() => {
  cleanup();
  localStorage.clear();
  resetGuestCartForTests();
  vi.unstubAllGlobals();
});

const product = {
  id: 7,
  name: "L.A. Woman",
  model: "180g reissue",
  serialNumber: "VS-LP-007",
  quantity: 8,
  price: 1650,
  distributor: "Elektra Records",
  description: "The final studio album with Jim Morrison.",
  warrantyStatus: "No warranty",
  imageUrl: null,
  category: { name: "Vinyl" },
  artist: { name: "The Doors" },
  genre: { name: "Rock" },
};

const render = (item) => renderToStaticMarkup(<ProductDetails product={item} />);

describe("ProductDetails", () => {
  test("renders every required product field", () => {
    const html = render(product);
    for (const text of [
      "L.A. Woman",
      "180g reissue",
      "VS-LP-007",
      "Elektra Records",
      "The final studio album with Jim Morrison.",
      "No warranty",
      "The Doors",
      "Rock",
      "Vinyl",
    ]) {
      expect(html).toContain(text);
    }
  });

  test("shows the stock quantity", () => {
    expect(render(product)).toContain("8 in stock");
  });

  test("shows the stock only once (SCRUM-196)", () => {
    renderComponent(<ProductDetails product={product} />);

    expect(screen.getAllByText(/in stock/i)).toHaveLength(1);
    expect(screen.queryByText("Quantity in stock")).toBeNull();
  });

  test("keeps the stock count visible when the cart already holds all of it", () => {
    addToGuestCart(7, 3, 3);
    renderComponent(<ProductDetails product={{ ...product, quantity: 3 }} />);

    expect(screen.getAllByText(/in stock/i)).toHaveLength(1);
    expect(screen.getByText("Only 3 left in stock")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Stock Limit Reached" }).disabled).toBe(true);
  });

  test("displays the average rating on the product detail page", () => {
    const ratedProduct = {
      ...product,
      averageRating: 4.7,
      ratingCount: 23,
    };

    const html = render(ratedProduct);

    expect(html).toContain("4.7 / 5 (23 ratings)");
    expect(html).toContain(
      "Average rating 4.7 out of 5, from 23 ratings"
    );
  });

  test("shows a low-stock warning at five or fewer", () => {
    expect(render({ ...product, quantity: 3 })).toContain("Only 3 left in stock");
  });

  test.each([0, -2])("out-of-stock quantity %s disables the add button", (quantity) => {
    const html = render({ ...product, quantity });
    expect(html).toContain("Out of stock");
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Out of Stock/);
  });

  test("in stock keeps the add button enabled", () => {
    expect(render(product)).not.toMatch(/class="product-add-button"[^>]*disabled/);
  });

  test("quantity controls stop at available stock and repeated adds stay within stock", () => {
    renderComponent(<ProductDetails product={{ ...product, quantity: 3 }} />);
    const increase = screen.getByRole("button", { name: "Increase quantity" });
    const addButton = screen.getByRole("button", { name: "Add to Cart" });

    fireEvent.click(increase);
    fireEvent.click(increase);

    expect(screen.getByText("3", { selector: ".product-quantity-control span" })).toBeTruthy();
    expect(increase.disabled).toBe(true);

    fireEvent.click(addButton);

    expect(getGuestCart()).toEqual([{ productId: 7, quantity: 3 }]);
    expect(screen.getByRole("button", { name: "Stock Limit Reached" }).disabled).toBe(true);
  });

  test("existing cart quantity reduces the remaining amount available", () => {
    addToGuestCart(7, 2, 3);
    renderComponent(<ProductDetails product={{ ...product, quantity: 3 }} />);

    const increase = screen.getByRole("button", { name: "Increase quantity" });
    expect(increase.disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Add to Cart" }).disabled).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Add to Cart" }));

    expect(getGuestCart()).toEqual([{ productId: 7, quantity: 3 }]);
  });

  test("repeated Add to Cart clicks cannot exceed stock", () => {
    renderComponent(<ProductDetails product={{ ...product, quantity: 2 }} />);
    const addButton = screen.getByRole("button", { name: "Add to Cart" });

    fireEvent.click(addButton);
    fireEvent.click(screen.getByRole("button", { name: "Add to Cart" }));
    fireEvent.click(screen.getByRole("button", { name: "Stock Limit Reached" }));

    expect(getGuestCart()).toEqual([{ productId: 7, quantity: 2 }]);
  });

  test("out-of-stock products disable quantity controls and cannot be added", () => {
    renderComponent(<ProductDetails product={{ ...product, quantity: 0 }} />);

    expect(screen.getByRole("button", { name: "Increase quantity" }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Out of Stock" }).disabled).toBe(true);
    expect(getGuestCart()).toEqual([]);
  });

  test("missing fields render a dash instead of undefined", () => {
    const html = render({ ...product, warrantyStatus: undefined, artist: null });
    expect(html).not.toContain("undefined");
    expect(html).toContain("—");
  });

  test("shows release year only when the API provides it", () => {
    expect(render(product)).not.toContain("Release year");
    expect(render({ ...product, releaseYear: 1971 })).toContain("1971");
  });

  test("shows label and release year together under the artist", () => {
    expect(render({ ...product, releaseYear: 1971 })).toContain("Elektra Records · 1971");
  });

  test("shows only the label when there is no release year", () => {
    const html = render(product);
    expect(html).toContain(">Elektra Records<");
    expect(html).not.toContain("·");
  });

  test("renders the cover image when imageUrl is set", () => {
    const html = render({ ...product, imageUrl: "/cover.png" });
    expect(html).toContain('src="/cover.png"');
    expect(html).not.toContain("placeholder-record-disc");
  });

  test("uses a placeholder when there is no cover image", () => {
    expect(render(product)).toContain("placeholder-record-disc");
  });

  test("shows a cart toast with the updated quantity after a successful add", () => {
    const { container } = renderComponent(<ProductDetails product={product} />);

    fireEvent.click(container.querySelector(".product-add-button"));

    expect(screen.getByText("Added L.A. Woman to your cart.")).toBeTruthy();
    expect(screen.getByText("Cart quantity: 1")).toBeTruthy();
    expect(getGuestCart()).toEqual([{ productId: 7, quantity: 1 }]);
  });

  test("preserves the cart error and shows no success toast when adding fails", () => {
    const invalidProduct = { ...product, id: "invalid" };
    const { container } = renderComponent(<ProductDetails product={invalidProduct} />);

    fireEvent.click(container.querySelector(".product-add-button"));

    expect(container.querySelector('[role="alert"]').textContent).toMatch(/Invalid product or quantity/);
    expect(container.querySelector(".cart-toast")).toBeNull();
    expect(getGuestCart()).toEqual([]);
  });


  test("wishlist button adds, restores, and removes a product through the API", async () => {
    saveAuthSession({
      token: "customer-token",
      user: { id: 8, role: "CUSTOMER" },
    });

    let isSaved = false;

    const okResponse = (data, status = 200) => ({
      ok: true,
      status,
      json: async () => data,
    });

    const fetchMock = vi.fn(async (url, options = {}) => {
      const method = options.method || "GET";

      if (url === "/api/cart" && method === "GET") {
        return okResponse({ items: [], itemCount: 0, total: 0 });
      }

      if (url === "/api/wishlist" && method === "GET") {
        return okResponse({
          items: isSaved ? [{ productId: product.id }] : [],
        });
      }

      if (url === `/api/wishlist/${product.id}` && method === "POST") {
        isSaved = true;
        return okResponse({ productId: product.id, added: true }, 201);
      }

      if (url === `/api/wishlist/${product.id}` && method === "DELETE") {
        isSaved = false;
        return okResponse({ productId: product.id, removed: true });
      }

      throw new Error(`Unexpected request: ${method} ${url}`);
    });

    vi.stubGlobal("fetch", fetchMock);

    const { unmount } = renderComponent(
      <ProductDetails product={product} />
    );

    const addHeart = await screen.findByRole("button", {
      name: "Add L.A. Woman to wishlist",
    });

    await waitFor(() => expect(addHeart.disabled).toBe(false));

    fireEvent.click(addHeart);

    expect(await screen.findByRole("button", {
      name: "Remove L.A. Woman from wishlist",
    })).toBeTruthy();

    expect(fetchMock.mock.calls.some(
      ([url, options]) =>
        url === "/api/wishlist/7" && options.method === "POST"
    )).toBe(true);

    unmount();

    renderComponent(<ProductDetails product={product} />);

    const removeHeart = await screen.findByRole("button", {
      name: "Remove L.A. Woman from wishlist",
    });

    await waitFor(() => expect(removeHeart.disabled).toBe(false));

    fireEvent.click(removeHeart);

    expect(await screen.findByRole("button", {
      name: "Add L.A. Woman to wishlist",
    })).toBeTruthy();

    expect(fetchMock.mock.calls.some(
      ([url, options]) =>
        url === "/api/wishlist/7" && options.method === "DELETE"
    )).toBe(true);
  });

  test("authenticated Add to Cart uses the account API and displays the returned cart quantity", async () => {
    saveAuthSession({
      token: "customer-token",
      user: { id: 8, role: "CUSTOMER" },
    });
    const backendItem = {
      productId: product.id,
      name: product.name,
      artist: "The Doors",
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
            items: itemAdded ? [backendItem] : [],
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
            items: [backendItem],
            itemCount: 1,
            total: product.price,
          }),
        };
      }

      throw new Error(`Unexpected request: ${method} ${url}`);
    });

    vi.stubGlobal("fetch", fetchMock);
    renderComponent(<ProductDetails product={product} />);

    const addButton = await screen.findByRole("button", { name: "Add to Cart" });
    await waitFor(() => expect(addButton.disabled).toBe(false));
    fireEvent.click(addButton);

    expect(await screen.findByText("Cart quantity: 1")).toBeTruthy();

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

    const addRequest = fetchMock.mock.calls.find(
      ([url, options]) =>
        url === "/api/cart/items" && options?.method === "POST"
    );

    expect(addRequest?.[1]).toEqual(
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          productId: product.id,
          quantity: 1,
        }),
      })
    );

    expect(getGuestCart()).toEqual([]);
  });

  test("authenticated add failures show no successful cart notification", async () => {
    saveAuthSession({
      token: "customer-token",
      user: { id: 8, role: "CUSTOMER" },
    });
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ items: [], itemCount: 0, total: 0 }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        json: async () => ({ error: "Only 2 in stock" }),
      }));

    const { container } = renderComponent(<ProductDetails product={product} />);
    const addButton = await screen.findByRole("button", { name: "Add to Cart" });
    await waitFor(() => expect(addButton.disabled).toBe(false));
    fireEvent.click(addButton);

    expect(await screen.findByText("Only 2 in stock")).toBeTruthy();
    expect(container.querySelector(".cart-toast")).toBeNull();
    expect(getGuestCart()).toEqual([]);
  });
});

describe("productFormat", () => {
  test("stockLabel", () => {
    expect(stockLabel(0)).toBe("Out of stock");
    expect(stockLabel(undefined)).toBe("Out of stock");
    expect(stockLabel(5)).toBe("Only 5 left in stock");
    expect(stockLabel(6)).toBe("6 in stock");
  });

  test("displayValue", () => {
    expect(displayValue(null)).toBe("—");
    expect(displayValue("")).toBe("—");
    expect(displayValue(0)).toBe("0");
  });

  test("formatPrice uses Turkish lira", () => {
    expect(formatPrice(1650)).toContain("1.650");
  });
});

describe("getFromOrder (back link to the order the record was opened from)", () => {
  test("returns the order number when it is a plain number", () => {
    expect(getFromOrder("?fromOrder=12")).toBe("12");
  });

  test.each(["", "?fromOrder=", "?fromOrder=abc", "?fromOrder=12/../x", "?other=3"])(
    "returns null for %s, so the page falls back to the catalogue link",
    (search) => {
      expect(getFromOrder(search)).toBeNull();
    },
  );
});

test("renders the sale price, struck-through original and rounded percentage", () => {
  const html = render({ ...product, price: 84.99, originalPrice: 99.99 });
  expect(html).toContain(formatPrice(84.99));
  expect(html).toContain(`<del>${formatPrice(99.99)}</del>`);
  expect(html).toContain("15% off");
});

test.each([undefined, null, 0, 1500, 1650])("hides discounts for originalPrice %s", (originalPrice) => {
  const html = render({ ...product, originalPrice });
  expect(html).toContain(formatPrice(product.price));
  expect(html).not.toContain("<del>");
  expect(html).not.toContain("% off");
});
