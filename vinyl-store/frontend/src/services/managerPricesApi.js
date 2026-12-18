
import { authenticatedFetch } from "./authenticatedFetch.js";
import { API_BASE_URL } from "./api.js";

export async function updateManagerProductPrice(token, id, price) {
  const response = await authenticatedFetch(
    `${API_BASE_URL}/api/products/${encodeURIComponent(id)}/price`,
    token,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ price }),
    }
  );

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      data?.error?.message ||
      data?.message ||
      (typeof data?.error === "string" ? data.error : null);

    throw new Error(
      message || `Could not update price (${response.status}).`
    );
  }

  if (!data || !Number.isFinite(Number(data.price))) {
    throw new Error("The server returned an invalid price response.");
  }

  return data;
}
