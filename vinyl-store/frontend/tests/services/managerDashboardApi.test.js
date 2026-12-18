
import {
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";

import { authenticatedFetch } from "../../src/services/authenticatedFetch.js";
import { getSalesDashboardSummary } from "../../src/services/managerDashboardApi.js";

vi.mock("../../src/services/api.js", () => ({
  API_BASE_URL: "http://localhost:4000",
}));

vi.mock("../../src/services/authenticatedFetch.js", () => ({
  authenticatedFetch: vi.fn(),
}));

beforeEach(() => {
  vi.resetAllMocks();
});

describe("SCRUM-239 Dashboard API", () => {
  test("requests revenue totals with authorization", async () => {
    authenticatedFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        from: "2026-12-11",
        to: "2026-12-17",
        totals: {
          revenue: 1000,
          cost: 600,
          profit: 400,
        },
        days: [],
      }),
    });

    const result = await getSalesDashboardSummary(
      "test-token",
      "2026-12-11",
      "2026-12-17"
    );

    expect(authenticatedFetch).toHaveBeenCalledWith(
      "http://localhost:4000/api/reports/revenue?from=2026-12-11&to=2026-12-17",
      "test-token",
      expect.objectContaining({
        method: "GET",
        headers: {
          Authorization: "Bearer test-token",
        },
      })
    );

    expect(result.totals.profit).toBe(400);
  });

  test("reports backend failures", async () => {
    authenticatedFetch.mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({
        error: { message: "Forbidden" },
      }),
    });

    await expect(
      getSalesDashboardSummary(
        "test-token",
        "2026-12-11",
        "2026-12-17"
      )
    ).rejects.toThrow("Forbidden");
  });

  test("rejects invalid financial data", async () => {
    authenticatedFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        from: "2026-12-11",
        to: "2026-12-17",
        totals: {
          revenue: "invalid",
          cost: 600,
          profit: 400,
        },
      }),
    });

    await expect(
      getSalesDashboardSummary(
        "test-token",
        "2026-12-11",
        "2026-12-17"
      )
    ).rejects.toThrow("invalid dashboard data");
  });
});

