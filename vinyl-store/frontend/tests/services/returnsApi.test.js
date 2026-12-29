// Tests for the return request service (SCRUM-241).
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  getMyReturns,
  getReturnOptions,
  getReturnRequests,
  requestReturn,
  reviewReturnRequest,
} from "../../src/services/returnsApi.js";

function respond(status, body) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("returnsApi", () => {
  test("getReturnOptions asks about one order with the token", async () => {
    const fetchMock = respond(200, { orderId: 4, canReturn: true });

    await expect(getReturnOptions("t1", 4)).resolves.toEqual({ orderId: 4, canReturn: true });

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/returns/options/4");
    expect(options.method).toBe("GET");
    expect(options.headers.Authorization).toBe("Bearer t1");
  });

  test("getMyReturns reads the customer's requests", async () => {
    const fetchMock = respond(200, []);

    await getMyReturns("t1");

    expect(fetchMock.mock.calls[0][0]).toBe("/api/returns/mine");
  });

  test("requestReturn posts the item, quantity and reason", async () => {
    const fetchMock = respond(201, { id: 1, status: "PENDING" });

    await requestReturn("t1", { orderItemId: 9, quantity: 2, reason: "Scratched" });

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/returns");
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual({ orderItemId: 9, quantity: 2, reason: "Scratched" });
  });

  test("an empty reason is left out", async () => {
    const fetchMock = respond(201, {});

    await requestReturn("t1", { orderItemId: 9, quantity: 1, reason: "" });

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ orderItemId: 9, quantity: 1 });
  });

  test("a refusal keeps the server's message and status", async () => {
    respond(409, { error: "You can return at most 1 of this record" });

    await expect(requestReturn("t1", { orderItemId: 9, quantity: 2 })).rejects.toMatchObject({
      message: "You can return at most 1 of this record",
      status: 409,
    });
  });

  test("a network failure has a readable message", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    await expect(getMyReturns("t1")).rejects.toThrow("Could not reach the server");
  });
});

describe("returnsApi for the sales manager (SCRUM-243)", () => {
  test("getReturnRequests asks for one status with the token", async () => {
    const fetchMock = respond(200, []);

    await getReturnRequests("sm", "APPROVED");

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/returns?status=APPROVED");
    expect(options.method).toBe("GET");
    expect(options.headers.Authorization).toBe("Bearer sm");
  });

  test("reviewReturnRequest sends the decision with PATCH", async () => {
    const fetchMock = respond(200, { id: 7, status: "REJECTED" });

    await reviewReturnRequest("sm", 7, "REJECTED");

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/returns/7");
    expect(options.method).toBe("PATCH");
    expect(JSON.parse(options.body)).toEqual({ status: "REJECTED" });
  });

  test("a request somebody else already reviewed keeps its 409 status", async () => {
    respond(409, { error: "This return request was already reviewed, it is APPROVED" });

    await expect(reviewReturnRequest("sm", 7, "APPROVED")).rejects.toMatchObject({
      status: 409,
      message: "This return request was already reviewed, it is APPROVED",
    });
  });
});
