
import { authenticatedFetch } from "./authenticatedFetch.js";
import { API_BASE_URL } from "./api.js";

export async function getSalesDashboardSummary(token, from, to, signal) {
  const query = new URLSearchParams({ from, to });

  const response = await authenticatedFetch(
    `${API_BASE_URL}/api/reports/revenue?${query}`,
    token,
    {
      method: "GET",
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      data?.error?.message ||
      data?.message ||
      (typeof data?.error === "string" ? data.error : null);

    throw new Error(
      message || `Could not load dashboard (${response.status}).`
    );
  }

  const totals = data?.totals;

  if (
    data?.from !== from ||
    data?.to !== to ||
    !totals ||
    !["revenue", "cost", "profit"].every(
      (key) =>
        typeof totals[key] === "number" &&
        Number.isFinite(totals[key])
    )
  ) {
    throw new Error("The server returned invalid dashboard data.");
  }

  return data;
}
