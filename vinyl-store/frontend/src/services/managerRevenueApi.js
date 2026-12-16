
import { authenticatedFetch } from "./authenticatedFetch.js";
import { API_BASE_URL } from "./api.js";

export async function getManagerRevenueReport(token, from, to, signal) {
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
      message || `Could not load revenue report (${response.status}).`
    );
  }

  const validMoney = (value) =>
    typeof value === "number" && Number.isFinite(value);

  const validTotals =
    data?.totals &&
    ["revenue", "cost", "profit"].every((key) =>
      validMoney(data.totals[key])
    );

  const validDays =
    Array.isArray(data?.days) &&
    data.days.every(
      (day) =>
        typeof day.date === "string" &&
        ["revenue", "cost", "profit"].every((key) =>
          validMoney(day[key])
        )
    );

  if (
    data?.from !== from ||
    data?.to !== to ||
    !validTotals ||
    !validDays
  ) {
    throw new Error("The server returned an invalid revenue report.");
  }

  return data;
}
