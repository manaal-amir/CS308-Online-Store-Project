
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

import ManagerRevenue from "../../src/pages/managerRevenue.jsx";
import { getAuthSession } from "../../src/utils/authSession.js";
import { getManagerRevenueReport } from "../../src/services/managerRevenueApi.js";

vi.mock("../../src/utils/authSession.js", () => ({
  getAuthSession: vi.fn(),
}));

vi.mock("../../src/services/managerRevenueApi.js", () => ({
  getManagerRevenueReport: vi.fn(),
}));

const sampleReport = {
  from: "2026-12-01",
  to: "2026-12-02",
  totals: {
    revenue: 300,
    cost: 400,
    profit: -100,
  },
  days: [
    {
      date: "2026-12-01",
      revenue: 100,
      cost: 150,
      profit: -50,
    },
    {
      date: "2026-12-02",
      revenue: 200,
      cost: 250,
      profit: -50,
    },
  ],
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

  getManagerRevenueReport.mockResolvedValue(sampleReport);
});

afterEach(() => {
  cleanup();
});

describe("SCRUM-238 Sales Manager Revenue Chart", () => {
  test("blocks unauthorized users", () => {
    getAuthSession.mockReturnValue({
      token: "customer-token",
      user: { role: "CUSTOMER" },
    });

    render(<ManagerRevenue />);

    expect(
      screen.getByRole("alert").textContent
    ).toContain("Only sales managers");

    expect(getManagerRevenueReport).not.toHaveBeenCalled();
  });

  test("loads a report and renders its chart", async () => {
    render(<ManagerRevenue />);

    expect(
      await screen.findByRole("img", {
        name: /Daily revenue, costs, and profit/,
      })
    ).toBeTruthy();

    expect(getManagerRevenueReport).toHaveBeenCalledWith(
      "sales-token",
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      expect.anything()
    );

    expect(screen.getByText("Net loss")).toBeTruthy();

    expect(
      screen.getByText("Daily Financial Performance")
    ).toBeTruthy();
  });

  test("rejects a reversed date range", async () => {
    render(<ManagerRevenue />);

    await screen.findByRole("img");

    fireEvent.change(
      screen.getByLabelText("From date"),
      { target: { value: "2026-12-20" } }
    );

    fireEvent.change(
      screen.getByLabelText("To date"),
      { target: { value: "2026-12-01" } }
    );

    expect(
      screen.getByRole("alert").textContent
    ).toContain("start date must be on or before");

    expect(
      screen.getByRole("button", {
        name: "Generate report",
      }).disabled
    ).toBe(true);

    expect(getManagerRevenueReport).toHaveBeenCalledTimes(1);
  });

  test("rejects date ranges longer than 731 days", async () => {
    render(<ManagerRevenue />);
    await screen.findByRole("img");

    fireEvent.change(
      screen.getByLabelText("From date"),
      { target: { value: "2020-01-01" } }
    );

    fireEvent.change(
      screen.getByLabelText("To date"),
      { target: { value: "2024-01-01" } }
    );

    expect(
      screen.getByRole("alert").textContent
    ).toContain("731 days");

    expect(
      screen.getByRole("button", {
        name: "Generate report",
      }).disabled
    ).toBe(true);
  });

  test("requests the selected date range", async () => {
    render(<ManagerRevenue />);
    await screen.findByRole("img");

    fireEvent.change(
      screen.getByLabelText("From date"),
      { target: { value: "2026-12-01" } }
    );

    fireEvent.change(
      screen.getByLabelText("To date"),
      { target: { value: "2026-12-02" } }
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Generate report",
      })
    );

    await waitFor(() => {
      expect(getManagerRevenueReport).toHaveBeenCalledWith(
        "sales-token",
        "2026-12-01",
        "2026-12-02",
        expect.anything()
      );
    });
  });

  test("shows API errors without fabricating report data", async () => {
    getManagerRevenueReport.mockRejectedValue(
      new Error("Report service unavailable")
    );

    render(<ManagerRevenue />);

    expect(
      await screen.findByRole("alert")
    ).toHaveProperty(
      "textContent",
      "Could not load report: Report service unavailable"
    );

    expect(
      screen.queryByRole("img")
    ).toBeNull();
  });

  test("displays an empty financial period", async () => {
    getManagerRevenueReport.mockResolvedValue({
      from: "2026-12-01",
      to: "2026-12-01",
      totals: {
        revenue: 0,
        cost: 0,
        profit: 0,
      },
      days: [
        {
          date: "2026-12-01",
          revenue: 0,
          cost: 0,
          profit: 0,
        },
      ],
    });

    render(<ManagerRevenue />);

    expect(
      await screen.findByText(
        "No sales or refunds occurred during this period."
      )
    ).toBeTruthy();

    expect(screen.getByText("Net profit")).toBeTruthy();
  });
});
