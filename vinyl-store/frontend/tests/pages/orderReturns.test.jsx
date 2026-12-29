// Tests for returns on the order history and order detail pages (SCRUM-241).
import React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import Orders from "../../src/pages/orders.jsx";
import OrderDetail from "../../src/pages/orderDetail.jsx";
import { getOrder, getOrders } from "../../src/services/ordersApi.js";
import { getMyReturns, getReturnOptions } from "../../src/services/returnsApi.js";
import { saveAuthSession } from "../../src/utils/authSession.js";
import { isRecentOrder } from "../../src/utils/returnStatus.js";

vi.mock("../../src/services/ordersApi.js", () => ({ getOrder: vi.fn(), getOrders: vi.fn(), cancelOrder: vi.fn() }));
vi.mock("../../src/services/returnsApi.js", () => ({
  getMyReturns: vi.fn(),
  getReturnOptions: vi.fn(),
  requestReturn: vi.fn(),
}));
vi.mock("../../src/components/layout/navBar.jsx", () => ({ default: () => <nav /> }));
vi.mock("../../src/components/layout/footer.jsx", () => ({ default: () => <footer /> }));

const daysAgo = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
const order = (id, status, days) => ({ id, status, total: 100, createdAt: daysAgo(days) });

beforeEach(() => {
  vi.resetAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  saveAuthSession({ token: "t1", user: { id: 1, role: "CUSTOMER" } });
  getMyReturns.mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
});

describe("order history", () => {
  test("offers a return only where the server says something can be returned", async () => {
    getOrders.mockResolvedValue([
      order(1, "DELIVERED", 3),
      order(2, "DELIVERED", 5),
      order(3, "PROCESSING", 1),
      order(4, "DELIVERED", 90),
    ]);
    getReturnOptions.mockImplementation((token, id) => Promise.resolve({ canReturn: id === 1 }));
    render(<Orders />);

    const link = await screen.findByRole("link", { name: "Return items from order 1" });
    expect(link.getAttribute("href")).toBe("/orders/1#returns");
    expect(screen.queryByRole("link", { name: "Return items from order 2" })).toBeNull();
    // only recent delivered orders are asked about
    expect(getReturnOptions.mock.calls.map((call) => call[1])).toEqual([1, 2]);
  });

  test("shows each status of an order's requests once", async () => {
    getOrders.mockResolvedValue([order(4, "DELIVERED", 90)]);
    getMyReturns.mockResolvedValue([
      { id: 1, orderId: 4, status: "PENDING" },
      { id: 2, orderId: 4, status: "PENDING" },
      { id: 3, orderId: 4, status: "REJECTED" },
    ]);
    render(<Orders />);

    expect(await screen.findByText("Return pending")).toBeTruthy();
    expect(screen.getAllByText("Return pending")).toHaveLength(1);
    expect(screen.getByText("Return rejected")).toBeTruthy();
  });

  test("still lists the orders when the returns cannot be loaded", async () => {
    getOrders.mockResolvedValue([order(1, "DELIVERED", 3)]);
    getMyReturns.mockRejectedValue(new Error("boom"));
    getReturnOptions.mockRejectedValue(new Error("boom"));
    render(<Orders />);

    expect(await screen.findByText("Order #1")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("asks nothing about returns when nothing was delivered", async () => {
    getOrders.mockResolvedValue([order(3, "PROCESSING", 1)]);
    render(<Orders />);

    await screen.findByText("Order #3");
    expect(getMyReturns).not.toHaveBeenCalled();
    expect(getReturnOptions).not.toHaveBeenCalled();
  });
});

describe("order detail", () => {
  const detail = (status) => ({
    ...order(4, status, 3),
    deliveryAddress: "1 Street",
    cardLast4: "4242",
    items: [],
  });

  test("a delivered order has a Returns section", async () => {
    getOrder.mockResolvedValue(detail("DELIVERED"));
    getReturnOptions.mockResolvedValue({ orderId: 4, canReturn: false, blockedReason: "Too late", items: [] });
    render(<OrderDetail id="4" />);

    expect(await screen.findByRole("heading", { name: "Returns" })).toBeTruthy();
    expect(await screen.findByText("Too late")).toBeTruthy();
  });

  test.each(["PROCESSING", "IN_TRANSIT", "CANCELLED"])("an order that is %s has none", async (status) => {
    getOrder.mockResolvedValue(detail(status));
    render(<OrderDetail id="4" />);

    await waitFor(() => expect(screen.getByRole("heading", { name: "Order #4" })).toBeTruthy());
    expect(screen.queryByRole("heading", { name: "Returns" })).toBeNull();
    expect(getReturnOptions).not.toHaveBeenCalled();
  });
});

describe("isRecentOrder", () => {
  test("covers the 30-day period with a margin, and nothing much older", () => {
    expect(isRecentOrder(daysAgo(30))).toBe(true);
    expect(isRecentOrder(daysAgo(31))).toBe(true);
    expect(isRecentOrder(daysAgo(40))).toBe(false);
    expect(isRecentOrder("not a date")).toBe(false);
  });
});
