
import React from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import Checkout from "../../src/pages/checkout.jsx";
import { getAuthSession } from "../../src/utils/authSession.js";
import { getAuthenticatedCart } from "../../src/services/cartApi.js";
import { getUserProfile } from "../../src/services/userProfileApi.js";
import { createOrder } from "../../src/services/api.js";

vi.mock("../../src/services/userProfileApi.js", () => ({ getUserProfile: vi.fn() }));
vi.mock("../../src/services/api.js", async (importOriginal) => ({
  ...await importOriginal(),
  createOrder: vi.fn(),
}));

vi.mock("../../src/utils/authSession.js", () => ({
  getAuthSession: vi.fn(),
  clearAuthSession: vi.fn(),
  expireAuthSession: vi.fn(),
  subscribeToAuthSession: vi.fn(() => () => {}),
}));

vi.mock("../../src/services/cartApi.js", () => ({
  getAuthenticatedCart: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  getAuthSession.mockReturnValue({ token: "test-token", user: { id: 8, role: "CUSTOMER" } });
  getUserProfile.mockResolvedValue({ homeAddress: "10 Saved Street" });

  getAuthenticatedCart.mockResolvedValue({
    items: [
      {
        productId: 17,
        name: "Test Record",
        quantity: 2,
        price: 100,
        lineTotal: 200,
      },
    ],
    itemCount: 2,
    total: 200,
  });
});

test("staff checkout displays a message without requesting the cart", () => {
  getAuthSession.mockReturnValue({ token: "staff-token", user: { id: 9, role: "PRODUCT_MANAGER" } });
  render(<Checkout />);

  expect(screen.getByRole("alert").textContent).toContain("Only customer accounts");
  expect(getAuthenticatedCart).not.toHaveBeenCalled();
});

test("checkout displays products from the server cart", async () => {
  render(<Checkout />);

  expect(await screen.findByText("Test Record")).toBeTruthy();
  expect(screen.getByText(/2 ×/)).toBeTruthy();
  expect(getAuthenticatedCart).toHaveBeenCalled();
});

function fillPaymentDetails() {
  for (const [label, value] of [
    ["Cardholder Name", "Test Customer"],
    ["Card Number", "4111111111111111"],
    ["Month", "12"],
    ["Year", String(new Date().getFullYear() + 1)],
    ["CVV", "123"],
  ]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
}

test("prefills the saved address and sends the edited address with the order", async () => {
  createOrder.mockResolvedValue({ id: 42 });
  vi.stubGlobal("location", { ...window.location, assign: vi.fn() });
  render(<Checkout />);

  const address = await screen.findByDisplayValue("10 Saved Street");
  fireEvent.change(address, { target: { value: "20 New Street" } });
  fillPaymentDetails();
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }));

  await waitFor(() => expect(createOrder).toHaveBeenCalledWith(
    expect.objectContaining({ deliveryAddress: "20 New Street" }),
    "test-token",
  ));
});

test("a stock conflict stops checkout and tells the customer the item sold out", async () => {
  createOrder.mockRejectedValue(Object.assign(
    new Error('Not enough stock for "Test Record"'),
    { status: 409 },
  ));
  const assign = vi.fn();
  vi.stubGlobal("location", { ...window.location, assign });
  render(<Checkout />);

  await screen.findByDisplayValue("10 Saved Street");
  fillPaymentDetails();
  const submit = screen.getByRole("button", { name: "Place Order" });
  getAuthenticatedCart.mockResolvedValue({
    items: [{ productId: 17, name: "Test Record", stock: 0 }],
  });
  fireEvent.click(submit);

  await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(
    /out of stock: test record.*weren’t charged/i,
  ));
  expect(screen.getByRole("link", { name: "Return to your cart" }).getAttribute("href")).toBe("/cart");
  expect(submit.disabled).toBe(true);
  expect(assign).not.toHaveBeenCalled();
});

test("allows manual address entry when the saved address cannot be loaded", async () => {
  getUserProfile.mockRejectedValue(new Error("Profile unavailable"));
  render(<Checkout />);

  expect(await screen.findByText(/could not load your saved address/i)).toBeTruthy();
  const address = screen.getByLabelText("Delivery Address");
  expect(address.value).toBe("");
  expect(address.required).toBe(true);
  expect(address.disabled).toBe(false);
});

test("links the delivery address to guidance and offers a return to the cart", async () => {
  render(<Checkout />);
  const address = await screen.findByDisplayValue("10 Saved Street");
  expect(screen.getByRole("link", { name: /back to cart/i }).getAttribute("href")).toBe("/cart");
  expect(document.getElementById(address.getAttribute("aria-describedby")).textContent).toContain("postal code");
});

test("links errors to fields, focuses the first invalid field and clears corrected errors", async () => {
  render(<Checkout />);
  const address = await screen.findByDisplayValue("10 Saved Street");
  await screen.findByText("Test Record");
  fireEvent.change(address, { target: { value: " " } });
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }));
  expect(document.activeElement).toBe(address);
  for (const label of ["Delivery Address", "Cardholder Name", "Card Number", "Month", "Year", "CVV"]) {
    const field = screen.getByLabelText(label);
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(field.getAttribute("aria-describedby").split(" ")[0]).role).toBe("alert");
  }
  fireEvent.change(address, { target: { value: "10 Main Street" } });
  expect(address.getAttribute("aria-describedby")).toBe("address-hint");
  expect(screen.getByLabelText("CVV").getAttribute("aria-invalid")).toBe("true");
  expect(createOrder).not.toHaveBeenCalled();
});
