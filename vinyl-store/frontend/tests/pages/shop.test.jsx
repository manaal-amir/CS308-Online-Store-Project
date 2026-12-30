// The shop's genre filter is built from the loaded products, not a fixed list.
import React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import Shop from "../../src/pages/shop.jsx";
import { getProducts } from "../../src/services/api.js";
import { saveAuthSession } from "../../src/utils/authSession.js";

vi.mock("../../src/services/api.js", () => ({ getProducts: vi.fn() }));
vi.mock("../../src/components/layout/navBar.jsx", () => ({ default: () => <nav /> }));
vi.mock("../../src/components/layout/footer.jsx", () => ({ default: () => <footer /> }));

function product(id, name, genre, category = "Vinyl") {
  return {
    id,
    name,
    price: 1000 + id,
    quantity: 5,
    genre: genre ? { name: genre } : null,
    category: { name: category },
    artist: { name: "Artist" },
    imageUrl: null,
    createdAt: "2026-11-20T10:00:00.000Z",
  };
}

function genreFilter() {
  return screen.getByRole("button", { name: /^Genre/ }).closest("section");
}

function genreNames() {
  return within(genreFilter())
    .queryAllByRole("checkbox")
    .map((box) => box.closest("label").textContent.trim());
}

// A record's name appears more than once on its card (title and cover), so count matches.
function isShown(name) {
  return screen.queryAllByText(name).length > 0;
}

async function catalogueLoaded() {
  await waitFor(() => expect(screen.queryByText("Loading records…")).toBeNull());
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  window.history.pushState({}, "", "/shop");
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ items: [] }) })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Shop genre filter", () => {
  test("sorting keeps the search text and matching results", async () => {
    window.history.replaceState({}, "", "/shop?search=Blue");
    getProducts.mockResolvedValue([
      product(1, "Kind of Blue", "Jazz"),
      product(2, "Abbey Road", "Rock"),
    ]);
    render(<Shop />);
    await catalogueLoaded();

    fireEvent.change(screen.getByRole("combobox", { name: "Sort by" }), {
      target: { value: "price-low" },
    });

    expect(window.location.search).toBe("?search=Blue");
    expect(isShown("Kind of Blue")).toBe(true);
    expect(isShown("Abbey Road")).toBe(false);
  });

  test("staff can browse the shop without loading a cart or wishlist", async () => {
    saveAuthSession({ token: "staff-token", user: { id: 9, role: "PRODUCT_MANAGER" } });
    getProducts.mockResolvedValue([product(1, "Kind of Blue", "Jazz")]);
    render(<Shop />);
    await catalogueLoaded();

    expect(isShown("Kind of Blue")).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });

  test("lists the genres of the loaded products, sorted", async () => {
    getProducts.mockResolvedValue([
      product(1, "Kind of Blue", "Jazz"),
      product(2, "Abbey Road", "Rock"),
      product(3, "Blue Train", "Jazz"),
    ]);
    render(<Shop />);

    await catalogueLoaded();

    expect(genreNames()).toEqual(["Jazz", "Rock"]);
  });

  test("a genre added by a product manager appears", async () => {
    getProducts.mockResolvedValue([
      product(1, "Kind of Blue", "Jazz"),
      product(2, "Mississippi Blues", "Blues"),
    ]);
    render(<Shop />);

    await catalogueLoaded();

    expect(genreNames()).toEqual(["Blues", "Jazz"]);
  });

  test("genres from the old fixed list are not shown when no record uses them", async () => {
    getProducts.mockResolvedValue([product(1, "Kind of Blue", "Jazz")]);
    render(<Shop />);

    await catalogueLoaded();

    expect(genreNames()).toEqual(["Jazz"]);
    for (const old of ["Pop", "Rock", "Classical", "Hip-Hop/Rap", "Electronic"]) {
      expect(within(genreFilter()).queryByText(old)).toBeNull();
    }
  });

  test("ticking a genre shows only that genre's records", async () => {
    getProducts.mockResolvedValue([
      product(1, "Kind of Blue", "Jazz"),
      product(2, "Abbey Road", "Rock"),
    ]);
    render(<Shop />);
    await catalogueLoaded();

    fireEvent.click(within(genreFilter()).getByLabelText("Rock"));

    await waitFor(() => expect(isShown("Kind of Blue")).toBe(false));
    expect(isShown("Abbey Road")).toBe(true);
  });

  test("a new genre can be used to filter right away", async () => {
    getProducts.mockResolvedValue([
      product(1, "Kind of Blue", "Jazz"),
      product(2, "Mississippi Blues", "Blues"),
    ]);
    render(<Shop />);
    await catalogueLoaded();

    fireEvent.click(within(genreFilter()).getByLabelText("Blues"));

    await waitFor(() => expect(isShown("Kind of Blue")).toBe(false));
    expect(isShown("Mississippi Blues")).toBe(true);
  });

  test("a genre that was ticked and then removed no longer hides everything", async () => {
    getProducts.mockResolvedValue([
      product(1, "Kind of Blue", "Jazz"),
      product(2, "Abbey Road", "Rock"),
    ]);
    render(<Shop />);
    await catalogueLoaded();
    fireEvent.click(within(genreFilter()).getByLabelText("Rock"));
    await waitFor(() => expect(isShown("Kind of Blue")).toBe(false));

    // The product manager removes Rock, so no record has that genre any more.
    getProducts.mockResolvedValue([product(1, "Kind of Blue", "Jazz")]);
    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "popularity" } });

    await waitFor(() => expect(genreNames()).toEqual(["Jazz"]));
    expect(isShown("Kind of Blue")).toBe(true);
  });

  test("shows no genre checkboxes when no record has a genre", async () => {
    getProducts.mockResolvedValue([product(1, "Untitled", null)]);
    render(<Shop />);

    await catalogueLoaded();

    expect(genreNames()).toEqual([]);
  });

  test("the format filter still comes from the loaded products", async () => {
    getProducts.mockResolvedValue([
      product(1, "Kind of Blue", "Jazz", "Vinyl"),
      product(2, "Blue Train", "Jazz", "Box set"),
    ]);
    render(<Shop />);

    await catalogueLoaded();

    const format = screen.getByRole("button", { name: /^Format/ }).closest("section");
    expect(within(format).getAllByRole("checkbox").map((box) => box.closest("label").textContent.trim())).toEqual([
      "Box set",
      "Vinyl",
    ]);
  });
});

describe("Shop search with filters", () => {
  function searchCatalogue() {
    window.history.replaceState({}, "", "/shop?search=Discovery");
    getProducts.mockResolvedValue([
      product(1, "Discovery", "Electronic"),
      { ...product(2, "Discovery Live", "Electronic"), quantity: 0 },
      product(3, "Kind of Blue", "Jazz"),
    ]);
  }

  test("selecting In stock keeps the search and filters its results", async () => {
    searchCatalogue();
    render(<Shop />);
    await catalogueLoaded();
    expect(isShown("Discovery Live")).toBe(true);
    expect(isShown("Kind of Blue")).toBe(false);

    fireEvent.click(screen.getByLabelText("In stock"));

    await waitFor(() => expect(isShown("Discovery Live")).toBe(false));
    expect(isShown("Discovery")).toBe(true);
    expect(isShown("Kind of Blue")).toBe(false);
    expect(window.location.search).toBe("?search=Discovery");
  });

  test("ticking a genre keeps the search", async () => {
    searchCatalogue();
    render(<Shop />);
    await catalogueLoaded();

    fireEvent.click(within(genreFilter()).getByLabelText("Electronic"));

    await waitFor(() => expect(isShown("Discovery")).toBe(true));
    expect(isShown("Kind of Blue")).toBe(false);
    expect(window.location.search).toBe("?search=Discovery");
  });

  test("Clear Filters resets the filters but leaves the search alone", async () => {
    searchCatalogue();
    render(<Shop />);
    await catalogueLoaded();
    fireEvent.click(screen.getByLabelText("In stock"));
    await waitFor(() => expect(isShown("Discovery Live")).toBe(false));

    fireEvent.click(screen.getByRole("button", { name: "Clear Filters" }));

    await waitFor(() => expect(isShown("Discovery Live")).toBe(true));
    expect(isShown("Kind of Blue")).toBe(false);
    expect(window.location.search).toBe("?search=Discovery");
  });

  test("only the Clear search button clears the search", async () => {
    searchCatalogue();
    render(<Shop />);
    await catalogueLoaded();
    fireEvent.click(screen.getByLabelText("In stock"));

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));

    await waitFor(() => expect(isShown("Kind of Blue")).toBe(true));
    expect(window.location.search).toBe("");
    expect(isShown("Discovery Live")).toBe(false); // the stock filter is still on
  });
});

test("shows the discount only on the reduced record", async () => {
  getProducts.mockResolvedValue([
    { ...product(1, "Kind of Blue", "Jazz"), price: 850, originalPrice: 1000 },
    { ...product(2, "Abbey Road", "Rock"), originalPrice: null },
  ]);
  render(<Shop />);
  const prices = (await screen.findByText("15% off")).parentElement;
  expect(prices.textContent).toContain("850,00");
  expect(prices.querySelector("del").textContent).toContain("1.000,00");
  expect(document.querySelectorAll("del")).toHaveLength(1);
});
