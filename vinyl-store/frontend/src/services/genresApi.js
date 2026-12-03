import { authenticatedFetch } from "./authenticatedFetch.js";
import { API_BASE_URL } from "./api.js";

// Product managers add and remove genres through /api/genres. There is no list route:
// the genres come from getProductOptions (GET /api/products/options).
// Errors carry the HTTP status, so the page can tell a duplicate name (409) from a
// genre that is already gone (404).
async function requestGenres(path, token, { method, body } = {}) {
  let response;

  try {
    response = await authenticatedFetch(`${API_BASE_URL}/api/genres${path}`, token, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new Error("Could not reach the server. Please try again later.");
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(
      (typeof data?.error === "string" && data.error) ||
        data?.message ||
        `Genre request failed (${response.status})`,
    );
    error.status = response.status;
    throw error;
  }

  return data;
}

// POST /api/genres: the name is required (up to 50 characters), the description is optional.
// A name that already exists, in any letter case, is refused with 409.
// Returns the new { id, name, description }.
export function addGenre(token, { name, description }) {
  return requestGenres("", token, {
    method: "POST",
    body: { name, ...(description ? { description } : {}) },
  });
}

// DELETE /api/genres/:id. Records and artists of that genre are kept, they just lose the
// genre. Returns { id, removed: true }, or 404 when the genre is already gone.
export function removeGenre(token, id) {
  return requestGenres(`/${encodeURIComponent(id)}`, token, { method: "DELETE" });
}
