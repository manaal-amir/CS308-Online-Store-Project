
import { authenticatedFetch } from "./authenticatedFetch.js";
import { API_BASE_URL } from "./api.js";

export async function applyManagerDiscount(token, rate, productIds) {
  const response = await authenticatedFetch(
    `${API_BASE_URL}/api/discounts`,
    token,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ rate, productIds }),
    }
  );

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      data?.error?.message ||
      data?.message ||
      (typeof data?.error === "string" ? data.error : null);

    throw new Error(
      message || `Could not apply discount (${response.status}).`
    );
  }

  if (
    !data ||
    !Array.isArray(data.products) ||
    !Number.isFinite(Number(data.rate))
  ) {
    throw new Error("The server returned an invalid discount result.");
  }

  return data;
}
