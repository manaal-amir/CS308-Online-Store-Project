
import React from "react";
import { beforeEach, afterEach, describe, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";

import ManagerPrices from "./managerPrices.jsx";
import { getProducts } from "../services/api.js";
import { getAuthSession } from "../utils/authSession.js";

vi.mock("../services/api.js", () => ({
  getProducts: vi.fn(),
}));

vi.mock("../utils/authSession.js", () => ({
  getAuthSession: vi.fn(),
}));

const products = [
  {
    id: 1,
    name: "Jazz Nights",
    model: "Vinyl LP",
    artist: "Miles Davis",
    price: 1250,
  },
  {
    id: 2,
    name: "Rock Classics",
    model: "Vinyl Album",
    artist: "Queen",
    price: 1800,
  },
];

beforeEach(() => {
  vi.resetAllMocks();

  getAuthSession.mockReturnValue({
    token: "test-token",
    user: { id: 1, role: "SALES_MANAGER" },
  });

  getProducts.mockResolvedValue(products);
});

afterEach(() => {
  cleanup();
});

describe("SCRUM-234 Sales Manager Prices page", () => {
  test("only sales managers can access the page", () => {
    getAuthSession.mockReturnValue({
      token: "customer-token",
      user: { id: 2, role: "CUSTOMER" },
    });

    render(<ManagerPrices />);

    expect(
      screen.getByRole("alert").textContent
    ).toContain("Only sales managers");

    expect(getProducts).not.toHaveBeenCalled();
  });

  test("loads real product data from the catalogue API", async () => {
    render(<ManagerPrices />);

    expect(await screen.findByText("Jazz Nights")).toBeTruthy();
    expect(screen.getByText("Rock Classics")).toBeTruthy();

    expect(getProducts).toHaveBeenCalledTimes(1);
  });

  test("filters products using the search field", async () => {
    render(<ManagerPrices />);

    await screen.findByText("Jazz Nights");

    fireEvent.change(
      screen.getByRole("searchbox", {
        name: "Search products",
      }),
      { target: { value: "Queen" } }
    );

    expect(screen.getByText("Rock Classics")).toBeTruthy();
    expect(screen.queryByText("Jazz Nights")).toBeNull();
  });

  test("allows editing a draft but does not fake saving", async () => {
    render(<ManagerPrices />);

    await screen.findByText("Jazz Nights");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Edit price for Jazz Nights",
      })
    );

    const input = screen.getByRole("textbox", {
      name: "New price for Jazz Nights",
    });

    fireEvent.change(input, {
      target: { value: "1500.50" },
    });

    expect(input.value).toBe("1500.50");

    expect(
      screen.getByRole("button", {
        name: "Save price (backend pending)",
      }).disabled
    ).toBe(true);

    fireEvent.change(input, {
      target: { value: "-5" },
    });

    expect(
      screen.getByRole("alert").textContent
    ).toContain("Enter a price");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Cancel",
      })
    );

    expect(
      screen.queryByRole("button", {
        name: "Save price (backend pending)",
      })
    ).toBeNull();
  });
});
