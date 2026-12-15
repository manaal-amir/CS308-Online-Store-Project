// Return requests: what a customer can still return, asking for a return and its status
// (SCRUM-241), and the sales manager reviewing the requests (SCRUM-243).
import { authenticatedFetch } from "./authenticatedFetch.js";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

// Shared request helper for /api/returns. Errors carry the HTTP status so the page can
// tell "please sign in" (401) from "no longer allowed" (409).
async function requestReturns(path, token, { method = "GET", body, signal } = {}) {
  let response;

  try {
    response = await authenticatedFetch(`${API_BASE}/api/returns${path}`, token, {
      method,
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error("Could not reach the server. Please try again later.");
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(
      data?.error || data?.message || `Return request failed (${response.status})`,
    );
    error.status = response.status;
    throw error;
  }

  return data;
}

// GET /api/returns/options/:orderId: { canReturn, returnDeadline, blockedReason, items }.
// Each item is { orderItemId, productName, purchasedQuantity, returnableQuantity, ... }.
export function getReturnOptions(token, orderId, signal) {
  return requestReturns(`/options/${encodeURIComponent(orderId)}`, token, { signal });
}

// GET /api/returns/mine: the customer's own requests, newest first.
export function getMyReturns(token, signal) {
  return requestReturns("/mine", token, { signal });
}

// POST /api/returns: one product of an order per request. The reason is optional.
export function requestReturn(token, { orderItemId, quantity, reason }) {
  return requestReturns("", token, {
    method: "POST",
    body: { orderItemId, quantity, ...(reason ? { reason } : {}) },
  });
}

// GET /api/returns?status=: the sales manager's queue (PENDING, APPROVED or REJECTED).
export function getReturnRequests(token, status, signal) {
  return requestReturns(`?status=${encodeURIComponent(status)}`, token, { signal });
}

// PATCH /api/returns/:id: the sales manager's decision, "APPROVED" or "REJECTED".
export function reviewReturnRequest(token, id, status) {
  return requestReturns(`/${encodeURIComponent(id)}`, token, { method: "PATCH", body: { status } });
}
