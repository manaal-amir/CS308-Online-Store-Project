// The headline rating at the top of the product page follows a rating the customer just saved,
// so it never contradicts the rating section below it.
import React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ProductDetail from "../../src/pages/productDetail.jsx";
import { getProductById } from "../../src/services/api.js";
import { getApprovedComments, getMyReview, postComment, rateProduct } from "../../src/services/reviewsApi.js";
import { saveAuthSession } from "../../src/utils/authSession.js";

vi.mock("../../src/services/api.js", async (importOriginal) => ({
  ...(await importOriginal()),
  getProductById: vi.fn(),
}));
vi.mock("../../src/services/reviewsApi.js", () => ({
  getMyReview: vi.fn(),
  rateProduct: vi.fn(),
  getApprovedComments: vi.fn(),
  postComment: vi.fn(),
}));
vi.mock("../../src/components/layout/navBar.jsx", () => ({ default: () => <nav /> }));
vi.mock("../../src/components/layout/footer.jsx", () => ({ default: () => <footer /> }));

const customer = { token: "cus-token", user: { id: 8, email: "c@example.com", role: "CUSTOMER" } };

function product(overrides = {}) {
  return {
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
    averageRating: null,
    ratingCount: 0,
    ...overrides,
  };
}

// The line at the top of the page, above the price.
const headline = () => document.querySelector(".product-info .average-rating")?.textContent.replace(/\s+/g, " ").trim();

async function openPageAsCustomer(productData, mine = { canReview: true, rating: null, hasPendingComment: false }) {
  saveAuthSession(customer);
  getProductById.mockResolvedValue(productData);
  getMyReview.mockResolvedValue(mine);
  render(<ProductDetail id="7" />);
  await screen.findByRole("heading", { name: "L.A. Woman" });
  await screen.findByRole("radio", { name: "4 stars" });
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  getApprovedComments.mockResolvedValue([]);
  postComment.mockResolvedValue({});
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ items: [] }) })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("headline rating on the product page", () => {
  test("starts as 'No ratings yet' for a record nobody has rated", async () => {
    await openPageAsCustomer(product());

    expect(headline()).toBe("No ratings yet");
  });

  test("updates straight away after the first rating, without reloading", async () => {
    rateProduct.mockResolvedValue({ productId: 7, value: 4, averageRating: 4, ratingCount: 1 });
    await openPageAsCustomer(product());

    fireEvent.click(screen.getByRole("radio", { name: "4 stars" }));

    await waitFor(() => expect(headline()).toBe("★ 4.0 / 5 (1 rating)"));
    expect(document.querySelector(".product-info .average-rating").getAttribute("aria-label")).toBe(
      "Average rating 4.0 out of 5, from 1 rating",
    );
  });

  test("agrees with the rating section below it", async () => {
    rateProduct.mockResolvedValue({ productId: 7, value: 4, averageRating: 4, ratingCount: 1 });
    await openPageAsCustomer(product());

    fireEvent.click(screen.getByRole("radio", { name: "4 stars" }));

    expect(await screen.findByText(/Average 4 out of 5 from 1 rating/)).toBeTruthy();
    expect(headline()).toContain("4.0 / 5 (1 rating)");
  });

  test("changes again when the customer changes their rating", async () => {
    rateProduct.mockResolvedValue({ productId: 7, value: 2, averageRating: 3.5, ratingCount: 2 });
    await openPageAsCustomer(product({ averageRating: 5, ratingCount: 2 }), {
      canReview: true,
      rating: 5,
      hasPendingComment: false,
    });
    expect(headline()).toBe("★ 5.0 / 5 (2 ratings)");

    fireEvent.click(screen.getByRole("radio", { name: "2 stars" }));

    await waitFor(() => expect(headline()).toBe("★ 3.5 / 5 (2 ratings)"));
  });

  test("keeps the old average when the rating is refused", async () => {
    rateProduct.mockRejectedValue(
      Object.assign(new Error("You can only rate records that have been delivered to you"), { status: 403 }),
    );
    await openPageAsCustomer(product({ averageRating: 4.5, ratingCount: 6 }));

    fireEvent.click(screen.getByRole("radio", { name: "1 star" }));

    expect((await screen.findByRole("alert")).textContent).toContain("delivered to you");
    expect(headline()).toBe("★ 4.5 / 5 (6 ratings)");
  });

  test("the rest of the page stays as it was", async () => {
    rateProduct.mockResolvedValue({ productId: 7, value: 4, averageRating: 4, ratingCount: 1 });
    await openPageAsCustomer(product());

    fireEvent.click(screen.getByRole("radio", { name: "4 stars" }));
    await waitFor(() => expect(headline()).toContain("4.0 / 5"));

    expect(screen.getByRole("heading", { name: "L.A. Woman" })).toBeTruthy();
    expect(screen.getAllByText("The Doors").length).toBeGreaterThan(0);
    expect(screen.getByText("8 in stock")).toBeTruthy();
  });
});
