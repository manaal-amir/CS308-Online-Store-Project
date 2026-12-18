// Tests for the genre add and remove helpers (SCRUM-65 / SCRUM-166).
import { afterEach, describe, expect, test, vi } from "vitest";
import { addGenre, removeGenre } from "../../src/services/genresApi.js";

function response(data, ok = true, status = 200) {
  return { ok, status, json: async () => data };
}

function stubFetch(result) {
  const fetchMock = vi.fn().mockResolvedValue(result);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("addGenre", () => {
  test("posts the name and description with the token", async () => {
    const created = { id: 9, name: "Blues", description: "Twelve bars" };
    const fetchMock = stubFetch(response(created, true, 201));

    await expect(addGenre("tok", { name: "Blues", description: "Twelve bars" })).resolves.toEqual(created);

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/genres");
    expect(options.method).toBe("POST");
    expect(options.headers.Authorization).toBe("Bearer tok");
    expect(options.headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(options.body)).toEqual({ name: "Blues", description: "Twelve bars" });
  });

  test("leaves the description out when there is none", async () => {
    const fetchMock = stubFetch(response({ id: 9, name: "Blues", description: null }, true, 201));

    await addGenre("tok", { name: "Blues", description: "" });

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ name: "Blues" });
  });

  test("keeps the status and message when the name already exists", async () => {
    stubFetch(response({ error: "A genre with this name already exists" }, false, 409));

    await expect(addGenre("tok", { name: "Jazz" })).rejects.toMatchObject({
      message: "A genre with this name already exists",
      status: 409,
    });
  });

  test("shows the validation message for a bad name", async () => {
    stubFetch(response({ error: "name is required" }, false, 400));

    await expect(addGenre("tok", { name: "" })).rejects.toMatchObject({
      message: "name is required",
      status: 400,
    });
  });
});

describe("removeGenre", () => {
  test("sends a DELETE for that genre", async () => {
    const fetchMock = stubFetch(response({ id: 4, removed: true }));

    await expect(removeGenre("tok", 4)).resolves.toEqual({ id: 4, removed: true });

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/genres/4");
    expect(options.method).toBe("DELETE");
    expect(options.headers.Authorization).toBe("Bearer tok");
    expect(options.body).toBeUndefined();
  });

  test("encodes the id so it cannot change the path", async () => {
    const fetchMock = stubFetch(response({}));

    await removeGenre("tok", "4/../5");

    expect(fetchMock.mock.calls[0][0]).toBe("/api/genres/4%2F..%2F5");
  });

  test("keeps the 404 status for a genre that is already gone", async () => {
    stubFetch(response({ error: "Genre not found" }, false, 404));

    await expect(removeGenre("tok", 4)).rejects.toMatchObject({ message: "Genre not found", status: 404 });
  });

  test("keeps the 403 status for a role that is not allowed", async () => {
    stubFetch(response({ error: "Forbidden" }, false, 403));

    await expect(removeGenre("tok", 4)).rejects.toMatchObject({ status: 403 });
  });
});

describe("errors", () => {
  test("falls back to a generic message when the body is not JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => {
          throw new Error("not json");
        },
      }),
    );

    await expect(removeGenre("tok", 4)).rejects.toMatchObject({
      message: "Genre request failed (500)",
      status: 500,
    });
  });

  test("reports an unreachable server in plain words", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    await expect(addGenre("tok", { name: "Blues" })).rejects.toThrow(
      "Could not reach the server. Please try again later.",
    );
  });
});
