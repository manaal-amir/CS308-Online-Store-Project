import { relationName } from "./productFormat.js";

// Builds the shop's filter options from the products that were actually loaded, so a genre
// or format a product manager adds shows up and one they remove disappears.
// Returns sorted genre and category names plus the highest price (for the price slider).
export function buildCatalogueFilters(products) {
  const genres = new Set();
  const categories = new Set();
  let priceCeiling = 0;

  for (const product of products) {
    const genre = relationName(product.genre);
    if (genre) genres.add(genre);

    const category = relationName(product.category);
    if (category) categories.add(category);

    const price = Number(product.price);
    if (Number.isFinite(price)) priceCeiling = Math.max(priceCeiling, price);
  }

  const byName = (first, second) => first.localeCompare(second);
  return {
    genres: [...genres].sort(byName),
    categories: [...categories].sort(byName),
    priceCeiling,
  };
}
