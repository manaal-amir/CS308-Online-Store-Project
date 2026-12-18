
import React from "react";
import {
  beforeEach,
  afterEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

import ManagerPrices from "../../src/pages/managerPrices.jsx";
import { getProducts } from "../../src/services/api.js";
import { getAuthSession } from "../../src/utils/authSession.js";
import { updateManagerProductPrice } from "../../src/services/managerPricesApi.js";

vi.mock("../../src/services/api.js", () => ({
  getProducts: vi.fn(),
}));

vi.mock("../../src/utils/authSession.js", () => ({
  getAuthSession: vi.fn(),
}));

vi.mock("../../src/services/managerPricesApi.js", () => ({
  updateManagerProductPrice: vi.fn(),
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
  test("blocks non-sales-manager users", () => {
    getAuthSession.mockReturnValue({
      token: "product-manager-token",
      user: { id: 2, role: "PRODUCT_MANAGER" },
    });

    render(<ManagerPrices />);

    expect(
      screen.getByRole("alert").textContent
    ).toContain("Only sales managers");

    expect(getProducts).not.toHaveBeenCalled();
  });

  test("loads products from the catalogue API", async () => {
    render(<ManagerPrices />);

    expect(await screen.findByText("Jazz Nights")).toBeTruthy();
    expect(screen.getByText("Rock Classics")).toBeTruthy();
    expect(getProducts).toHaveBeenCalledTimes(1);
  });

  test("searches products by artist", async () => {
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

  test("rejects invalid prices before sending an API request", async () => {
    render(<ManagerPrices />);

    await screen.findByText("Jazz Nights");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Edit price for Jazz Nights",
      })
    );

    fireEvent.change(
      screen.getByRole("textbox", {
        name: "New price for Jazz Nights",
      }),
      { target: { value: "-5" } }
    );

    expect(
      screen.getByRole("button", {
        name: "Save price",
      }).disabled
    ).toBe(true);

    expect(updateManagerProductPrice).not.toHaveBeenCalled();
  });

  test("saves a valid price using the authenticated API", async () => {
    updateManagerProductPrice.mockResolvedValue({
      id: 1,
      price: 1500.5,
      discountRemoved: false,
    });

    render(<ManagerPrices />);
    await screen.findByText("Jazz Nights");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Edit price for Jazz Nights",
      })
    );

    fireEvent.change(
      screen.getByRole("textbox", {
        name: "New price for Jazz Nights",
      }),
      { target: { value: "1500.50" } }
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Save price",
      })
    );

    await waitFor(() => {
      expect(updateManagerProductPrice).toHaveBeenCalledWith(
        "test-token",
        1,
        1500.5
      );
    });

    expect(
      await screen.findByText("Price updated successfully.")
    ).toBeTruthy();

    expect(screen.getByText(/1\.500,50/)).toBeTruthy();
  });

  test("shows an error and keeps the editor open if saving fails", async () => {
    updateManagerProductPrice.mockRejectedValue(
      new Error("Price change rejected")
    );

    render(<ManagerPrices />);
    await screen.findByText("Jazz Nights");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Edit price for Jazz Nights",
      })
    );

    fireEvent.change(
      screen.getByRole("textbox", {
        name: "New price for Jazz Nights",
      }),
      { target: { value: "1550" } }
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Save price",
      })
    );

    expect(
      await screen.findByText("Price change rejected")
    ).toBeTruthy();

    expect(
      screen.getByRole("textbox", {
        name: "New price for Jazz Nights",
      }).value
    ).toBe("1550");
  });

  test("explains when changing a price removes a discount", async () => {
    getProducts.mockResolvedValue([
      {
        ...products[0],
        originalPrice: 2000,
      },
    ]);

    updateManagerProductPrice.mockResolvedValue({
      id: 1,
      price: 1600,
      discountRemoved: true,
    });

    render(<ManagerPrices />);
    await screen.findByText("Jazz Nights");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Edit price for Jazz Nights",
      })
    );

    expect(
      screen.getByText(/Setting a new price removes the existing discount/)
    ).toBeTruthy();

    fireEvent.change(
      screen.getByRole("textbox", {
        name: "New price for Jazz Nights",
      }),
      { target: { value: "1600" } }
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Save price",
      })
    );

    expect(
      await screen.findByText(
        /The existing discount was removed/
      )
    ).toBeTruthy();
  });
});
