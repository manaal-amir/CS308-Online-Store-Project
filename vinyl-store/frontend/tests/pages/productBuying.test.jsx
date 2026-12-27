// The buying controls sit together, before the wish list button (SCRUM-221).
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ProductDetails } from "../../src/pages/productDetail.jsx";
import { resetGuestCartForTests } from "../../src/utils/guestCart.js";
import { formatPrice } from "../../src/utils/productFormat.js";

const product = {
  id: 7,
  name: "L.A. Woman",
  quantity: 8,
  price: 1650,
  description: "The final studio album with Jim Morrison.",
  category: { name: "Vinyl" },
  artist: { name: "The Doors" },
  genre: { name: "Rock" },
};

afterEach(() => {
  cleanup();
  localStorage.clear();
  resetGuestCartForTests();
});

// True when `second` comes after `first` on the page.
const follows = (first, second) =>
  Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

function parts() {
  return {
    price: screen.getByText(formatPrice(1650)),
    stock: screen.getByText("8 in stock"),
    quantity: screen.getByRole("group", { name: "Quantity" }),
    add: screen.getByRole("button", { name: "Add to Cart" }),
    wish: screen.getByRole("button", { name: "Add L.A. Woman to wishlist" }),
  };
}

test("price, stock, quantity and Add to Cart come in order, before the wish list", () => {
  render(<ProductDetails product={product} />);
  const { price, stock, quantity, add, wish } = parts();

  expect(follows(price, stock)).toBe(true);
  expect(follows(stock, quantity)).toBe(true);
  expect(follows(quantity, add)).toBe(true);
  expect(follows(add, wish)).toBe(true);
});

test("the buying controls share one block that does not hold the wish list button", () => {
  render(<ProductDetails product={product} />);
  const { price, stock, quantity, add, wish } = parts();
  const block = price.closest(".product-buy");

  for (const element of [stock, quantity, add]) expect(block).toContainElement(element);
  expect(block).not.toContainElement(wish);
});
