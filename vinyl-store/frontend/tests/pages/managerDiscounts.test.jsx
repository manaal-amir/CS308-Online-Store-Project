
import React from "react";
import {
  afterEach,
  beforeEach,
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

import ManagerDiscounts from "../../src/pages/managerDiscounts.jsx";
import { getProducts } from "../../src/services/api.js";
import { getAuthSession } from "../../src/utils/authSession.js";
import { applyManagerDiscount } from "../../src/services/managerDiscountsApi.js";

vi.mock("../../src/services/api.js", () => ({
  getProducts: vi.fn(),
}));

vi.mock("../../src/utils/authSession.js", () => ({
  getAuthSession: vi.fn(),
}));

vi.mock("../../src/services/managerDiscountsApi.js", () => ({
  applyManagerDiscount: vi.fn(),
}));

const products = [
  {
    id: 1,
    name: "Jazz Nights",
    model: "Vinyl LP",
    artist: "Miles Davis",
    price: 1250,
    originalPrice: null,
  },
  {
    id: 2,
    name: "Rock Classics",
    model: "Vinyl Album",
    artist: "Queen",
    price: 1800,
    originalPrice: null,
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

describe("SCRUM-236 Sales Manager Discounts", () => {
  test("blocks users who are not sales managers", () => {
    getAuthSession.mockReturnValue({
      token: "customer-token",
      user: { role: "CUSTOMER" },
    });

    render(<ManagerDiscounts />);

    expect(
      screen.getByRole("alert").textContent
    ).toContain("Only sales managers");

    expect(getProducts).not.toHaveBeenCalled();
  });

  test("loads products from the catalogue API", async () => {
    render(<ManagerDiscounts />);

    expect(
      await screen.findByText("Jazz Nights")
    ).toBeTruthy();

    expect(
      screen.getByText("Rock Classics")
    ).toBeTruthy();

    expect(getProducts).toHaveBeenCalledTimes(1);
  });

  test("filters records and selects matching products", async () => {
    render(<ManagerDiscounts />);
    await screen.findByText("Jazz Nights");

    fireEvent.change(
      screen.getByRole("searchbox", {
        name: "Search records",
      }),
      { target: { value: "Jazz" } }
    );

    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "Select all matching records",
      })
    );

    expect(screen.getByText("1 selected")).toBeTruthy();

    expect(
      screen.getByRole("checkbox", {
        name: "Select Jazz Nights",
      }).checked
    ).toBe(true);

    expect(
      screen.queryByText("Rock Classics")
    ).toBeNull();
  });

  test("cannot apply a discount without selected records", async () => {
    render(<ManagerDiscounts />);
    await screen.findByText("Jazz Nights");

    expect(
      screen.getByRole("button", {
        name: /Apply discount to/,
      }).disabled
    ).toBe(true);

    expect(applyManagerDiscount).not.toHaveBeenCalled();
  });

  test("rejects invalid percentages", async () => {
    render(<ManagerDiscounts />);
    await screen.findByText("Jazz Nights");

    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "Select Jazz Nights",
      })
    );

    fireEvent.change(
      screen.getByRole("textbox", {
        name: "Discount percentage",
      }),
      { target: { value: "100" } }
    );

    expect(
      screen.getByRole("button", {
        name: /Apply discount to/,
      }).disabled
    ).toBe(true);

    fireEvent.change(
      screen.getByRole("textbox", {
        name: "Discount percentage",
      }),
      { target: { value: "15.123" } }
    );

    expect(
      screen.getByRole("button", {
        name: /Apply discount to/,
      }).disabled
    ).toBe(true);

    expect(applyManagerDiscount).not.toHaveBeenCalled();
  });

  test("applies a discount to multiple selected products", async () => {
    applyManagerDiscount.mockResolvedValue({
      discountId: 1,
      rate: 15,
      products: [
        {
          id: 1,
          name: "Jazz Nights",
          originalPrice: 1250,
          price: 1062.5,
        },
        {
          id: 2,
          name: "Rock Classics",
          originalPrice: 1800,
          price: 1530,
        },
      ],
      emails: { sent: 0, captured: 0, failed: 0 },
    });

    render(<ManagerDiscounts />);
    await screen.findByText("Jazz Nights");

    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "Select Jazz Nights",
      })
    );

    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "Select Rock Classics",
      })
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Apply discount to 2 record(s)",
      })
    );

    await waitFor(() => {
      expect(applyManagerDiscount).toHaveBeenCalledWith(
        "test-token",
        15,
        [1, 2]
      );
    });

    expect(
      await screen.findByText(
        "15% discount applied to 2 record(s) successfully. Wishlist emails sent: 0. Captured locally: 0. Failed: 0."
      )
    ).toBeTruthy();

    expect(
      screen.getByText(/1\.062,50/)
    ).toBeTruthy();

    expect(screen.getByText("0 selected")).toBeTruthy();
  });

  test("preserves the selection if the API rejects the discount", async () => {
    applyManagerDiscount.mockRejectedValue(
      new Error("Product not found: 1")
    );

    render(<ManagerDiscounts />);
    await screen.findByText("Jazz Nights");

    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "Select Jazz Nights",
      })
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Apply discount to 1 record(s)",
      })
    );

    expect(
      await screen.findByText("Product not found: 1")
    ).toBeTruthy();

    expect(
      screen.getByRole("checkbox", {
        name: "Select Jazz Nights",
      }).checked
    ).toBe(true);
  });

  test("previews replacement discounts from the original price", async () => {
    getProducts.mockResolvedValue([
      {
        ...products[0],
        price: 800,
        originalPrice: 1000,
      },
    ]);

    render(<ManagerDiscounts />);
    await screen.findByText("Jazz Nights");

    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "Select Jazz Nights",
      })
    );

    // 15% off the original 1000 = 850,
    // not 15% off the already discounted 800.
    expect(
      screen.getByText(/850,00/)
    ).toBeTruthy();
  });
});
