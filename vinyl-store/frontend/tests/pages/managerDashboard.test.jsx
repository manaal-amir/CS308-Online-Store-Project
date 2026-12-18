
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

import ManagerDashboard from "../../src/pages/managerDashboard.jsx";
import { getAuthSession } from "../../src/utils/authSession.js";
import { getSalesDashboardSummary } from "../../src/services/managerDashboardApi.js";

vi.mock("../../src/utils/authSession.js", () => ({
  getAuthSession: vi.fn(),
}));

vi.mock("../../src/services/managerDashboardApi.js", () => ({
  getSalesDashboardSummary: vi.fn(),
}));

const report = {
  totals: {
    revenue: 12000,
    cost: 7000,
    profit: 5000,
  },
  days: [],
};

beforeEach(() => {
  vi.resetAllMocks();

  getAuthSession.mockReturnValue({
    token: "sales-token",
    user: {
      id: 1,
      role: "SALES_MANAGER",
    },
  });

  getSalesDashboardSummary.mockResolvedValue(report);
});

afterEach(() => {
  cleanup();
});

describe("SCRUM-239 Sales Manager Dashboard", () => {
  test("blocks unauthorized users", () => {
    getAuthSession.mockReturnValue({
      token: "customer-token",
      user: { role: "CUSTOMER" },
    });

    render(<ManagerDashboard />);

    expect(
      screen.getByRole("alert").textContent
    ).toContain("Only sales managers");

    expect(getSalesDashboardSummary).not.toHaveBeenCalled();
  });

  test("loads real reporting data for a seven-day period", async () => {
    render(<ManagerDashboard />);

    await waitFor(() => {
      expect(getSalesDashboardSummary).toHaveBeenCalledTimes(1);
    });

    const [token, from, to] =
      getSalesDashboardSummary.mock.calls[0];

    expect(token).toBe("sales-token");

    const dayCount =
      (Date.parse(`${to}T00:00:00Z`) -
        Date.parse(`${from}T00:00:00Z`)) /
        (24 * 60 * 60 * 1000) +
      1;

    expect(dayCount).toBe(7);

    expect(
      await screen.findByText(/12\.000,00/)
    ).toBeTruthy();

    expect(
      screen.getByText(/7\.000,00/)
    ).toBeTruthy();
  });

  test("shows a loss when profit is negative", async () => {
    getSalesDashboardSummary.mockResolvedValue({
      totals: {
        revenue: 100,
        cost: 200,
        profit: -100,
      },
      days: [],
    });

    render(<ManagerDashboard />);

    expect(
      await screen.findByText("Net loss")
    ).toBeTruthy();

    expect(
      screen.getByText(/-.*100,00/)
    ).toBeTruthy();
  });

  test("only links to features registered in the app", async () => {
    render(
      <ManagerDashboard
        availablePaths={[
          "/manager/invoices",
          "/manager/returns",
        ]}
      />
    );

    await screen.findByText(/12\.000,00/);

    const links = screen.getAllByRole("link");

    expect(links).toHaveLength(2);

    expect(links.map((link) => link.getAttribute("href")))
      .toEqual([
        "/manager/invoices",
        "/manager/returns",
      ]);

    expect(
      screen.getAllByText("Available after feature merge")
    ).toHaveLength(3);
  });

  test("enables new tool links when routes become available", () => {
    render(
      <ManagerDashboard
        availablePaths={[
          "/manager/prices",
          "/manager/discounts",
          "/manager/revenue",
          "/manager/invoices",
          "/manager/returns",
        ]}
      />
    );

    expect(screen.getAllByRole("link")).toHaveLength(5);
  });

  test("shows errors and supports retrying", async () => {
    getSalesDashboardSummary
      .mockRejectedValueOnce(new Error("Reporting unavailable"))
      .mockResolvedValueOnce(report);

    render(<ManagerDashboard />);

    expect(
      await screen.findByText(
        /Could not load sales overview: Reporting unavailable/
      )
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Try again",
      })
    );

    await waitFor(() => {
      expect(getSalesDashboardSummary).toHaveBeenCalledTimes(2);
    });

    expect(
      await screen.findByText(/12\.000,00/)
    ).toBeTruthy();
  });
});
