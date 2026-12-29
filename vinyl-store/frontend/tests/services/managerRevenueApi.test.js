
import {
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";

import { getManagerRevenueReport } from "../../src/services/managerRevenueApi.js";
import { authenticatedFetch } from "../../src/services/authenticatedFetch.js";

vi.mock("../../src/services/api.js", () => ({
  API_BASE_URL: "http://localhost:4000",
}));

vi.mock("../../src/services/authenticatedFetch.js", () => ({
  authenticatedFetch: vi.fn(),
}));

const responseData = {
  from: "2026-12-01",
  to: "2026-12-02",
  totals: { revenue: 100, cost: 60, profit: 40 },
  days: [
    {
      date: "2026-12-01",
      revenue: 100,
      cost: 60,
      profit: 40,
    },
  ],
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe("SCRUM-238 Revenue API", () => {
  test("sends authenticated GET request with dates", async () => {
    authenticatedFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => responseData,
    });

    const result = await getManagerRevenueReport(
      "test-token",
      "2026-12-01",
      "2026-12-02"
    );

    expect(authenticatedFetch).toHaveBeenCalledWith(
      "http://localhost:4000/api/reports/revenue?from=2026-12-01&to=2026-12-02",
      "test-token",
      expect.objectContaining({
        method: "GET",
        headers: {
          Authorization: "Bearer test-token",
        },
      })
    );

    expect(result.totals.profit).toBe(40);
  });

  test("surfaces backend validation errors", async () => {
    authenticatedFetch.mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({
        error: {
          message: "Invalid date range",
        },
      }),
    });

    await expect(
      getManagerRevenueReport(
        "test-token",
        "2026-12-20",
        "2026-12-01"
      )
    ).rejects.toThrow("Invalid date range");
  });

  test("rejects malformed report responses", async () => {
    authenticatedFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        from: "2026-12-01",
        to: "2026-12-02",
        totals: null,
        days: [],
      }),
    });

    await expect(
      getManagerRevenueReport(
        "test-token",
        "2026-12-01",
        "2026-12-02"
      )
    ).rejects.toThrow("invalid revenue report");
  });
});
