// Tests for the shop's filter options built from the loaded products.
import { describe, expect, test } from "vitest";
import { buildCatalogueFilters } from "../../src/utils/catalogueFilters.js";

const products = [
  { id: 1, price: 1450, genre: { name: "Jazz" }, category: { name: "Vinyl" } },
  { id: 2, price: 900, genre: { name: "Rock" }, category: { name: "Vinyl" } },
  { id: 3, price: "2100.50", genre: { name: "Jazz" }, category: { name: "Box set" } },
];

describe("buildCatalogueFilters", () => {
  test("lists each genre once, sorted by name", () => {
    expect(buildCatalogueFilters(products).genres).toEqual(["Jazz", "Rock"]);
  });

  test("lists each category once, sorted by name", () => {
    expect(buildCatalogueFilters(products).categories).toEqual(["Box set", "Vinyl"]);
  });

  test("finds the highest price for the slider, including prices sent as text", () => {
    expect(buildCatalogueFilters(products).priceCeiling).toBe(2100.5);
  });

  test("a genre a product manager adds shows up", () => {
    const withNew = [...products, { id: 4, price: 500, genre: { name: "Blues" }, category: { name: "Vinyl" } }];

    expect(buildCatalogueFilters(withNew).genres).toEqual(["Blues", "Jazz", "Rock"]);
  });

  test("a genre nothing uses any more disappears", () => {
    const withoutRock = products.filter((product) => product.genre.name !== "Rock");

    expect(buildCatalogueFilters(withoutRock).genres).toEqual(["Jazz"]);
  });

  test("accepts genre names given as plain text", () => {
    const plain = [{ id: 1, price: 10, genre: "Pop", category: "Vinyl" }];

    expect(buildCatalogueFilters(plain).genres).toEqual(["Pop"]);
  });

  test("ignores records with no genre or category", () => {
    const sparse = [
      { id: 1, price: 10, genre: null, category: null },
      { id: 2, price: 20 },
    ];

    expect(buildCatalogueFilters(sparse)).toEqual({ genres: [], categories: [], priceCeiling: 20 });
  });

  test("returns empty options for an empty catalogue", () => {
    expect(buildCatalogueFilters([])).toEqual({ genres: [], categories: [], priceCeiling: 0 });
  });

  test("ignores a price that is not a number", () => {
    expect(buildCatalogueFilters([{ id: 1, price: "n/a" }, { id: 2, price: 30 }]).priceCeiling).toBe(30);
  });
});
