// Tests for returns on the order detail page (SCRUM-241).
import React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import ReturnSection from "../../../src/components/returns/returnSection.jsx";
import { getMyReturns, getReturnOptions, requestReturn } from "../../../src/services/returnsApi.js";
import { getAuthSession, saveAuthSession } from "../../../src/utils/authSession.js";
import { formatPrice } from "../../../src/utils/productFormat.js";

vi.mock("../../../src/services/returnsApi.js", () => ({
  getMyReturns: vi.fn(),
  getReturnOptions: vi.fn(),
  requestReturn: vi.fn(),
}));

const item = (orderItemId, productName, returnableQuantity) => ({
  orderItemId,
  productName,
  returnableQuantity,
  purchasedQuantity: 2,
});

const open = {
  orderId: 4,
  canReturn: true,
  returnDeadline: "2026-12-30",
  blockedReason: null,
  items: [item(11, "Blue Train", 2), item(12, "Kind of Blue", 1), item(13, "Mingus", 0)],
};

const closed = {
  ...open,
  canReturn: false,
  blockedReason: "The 30-day return period for this order ended on 2026-11-01",
  items: [item(11, "Blue Train", 0)],
};

const request = (id, status, extra = {}) => ({
  id,
  orderId: 4,
  productName: "Blue Train",
  quantity: 1,
  refundAmount: 900,
  status,
  requestedAt: "2026-12-12T10:00:00.000Z",
  ...extra,
});

function show(options = open, mine = []) {
  getReturnOptions.mockResolvedValue(options);
  getMyReturns.mockResolvedValue(mine);
  render(<ReturnSection orderId={4} token="t1" />);
}

async function openForm() {
  fireEvent.click(await screen.findByRole("button", { name: "Return items" }));
}

function choose(name, count) {
  fireEvent.change(screen.getByLabelText(`Quantity to return of ${name}`), {
    target: { value: String(count) },
  });
}

const send = () => fireEvent.click(screen.getByRole("button", { name: "Send return request" }));

beforeEach(() => {
  vi.resetAllMocks();
  sessionStorage.clear();
  localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe("what is shown", () => {
  test("offers a return and says until when", async () => {
    show();

    expect(await screen.findByRole("button", { name: "Return items" })).toBeTruthy();
    expect(screen.getByText("You can return records from this order until 30 Dec 2026.")).toBeTruthy();
    expect(getReturnOptions).toHaveBeenCalledWith("t1", 4, expect.anything());
  });

  test("shows the server's reason when nothing can be returned", async () => {
    show(closed);

    expect(await screen.findByText(closed.blockedReason)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Return items" })).toBeNull();
  });

  test("lists this order's requests with their status and money", async () => {
    show(open, [
      request(1, "PENDING"),
      request(2, "APPROVED"),
      request(3, "REJECTED"),
      request(4, "APPROVED", { orderId: 99, productName: "From another order" }),
    ]);

    const rows = within(await screen.findByRole("list", { name: "Your return requests" })).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain("Pending");
    expect(rows[0].textContent).toContain(`${formatPrice(900)} if approved`);
    expect(rows[1].textContent).toContain("Approved");
    expect(rows[1].textContent).toContain(`${formatPrice(900)} refunded`);
    expect(rows[2].textContent).toContain("Rejected");
    expect(rows[2].textContent).toContain("No refund");
    expect(screen.queryByText(/From another order/)).toBeNull();
  });

  test("shows a loading problem", async () => {
    getReturnOptions.mockRejectedValue(new Error("Could not reach the server. Please try again later."));
    getMyReturns.mockResolvedValue([]);
    render(<ReturnSection orderId={4} token="t1" />);

    expect((await screen.findByRole("alert")).textContent).toContain("Could not reach the server");
  });

  test("an expired session (401) is cleared", async () => {
    saveAuthSession({ token: "t1", user: { id: 1, role: "CUSTOMER" } });
    getReturnOptions.mockRejectedValue(Object.assign(new Error("Unauthorized"), { status: 401 }));
    getMyReturns.mockResolvedValue([]);
    render(<ReturnSection orderId={4} token="t1" />);

    await waitFor(() => expect(getAuthSession()).toBeNull());
  });
});

describe("asking for a return", () => {
  test("only returnable records are offered, up to the returnable quantity", async () => {
    show();
    await openForm();

    const options = (name) =>
      [...screen.getByLabelText(`Quantity to return of ${name}`).options].map((option) => option.value);
    expect(options("Blue Train")).toEqual(["0", "1", "2"]);
    expect(options("Kind of Blue")).toEqual(["0", "1"]);
    expect(screen.queryByLabelText("Quantity to return of Mingus")).toBeNull();
    expect(screen.getByRole("button", { name: "Send return request" }).disabled).toBe(true);
  });

  test("sends one request per chosen record, then shows the new status", async () => {
    show();
    await openForm();
    requestReturn.mockResolvedValue({});
    getMyReturns.mockResolvedValue([request(1, "PENDING")]);

    choose("Blue Train", 2);
    choose("Kind of Blue", 1);
    fireEvent.change(screen.getByLabelText("Reason (optional)"), { target: { value: "  Scratched  " } });
    send();

    expect(await screen.findByText("Return request sent. A sales manager will review it.")).toBeTruthy();
    expect(requestReturn.mock.calls).toEqual([
      ["t1", { orderItemId: 11, quantity: 2, reason: "Scratched" }],
      ["t1", { orderItemId: 12, quantity: 1, reason: "Scratched" }],
    ]);
    expect(await screen.findByText("Pending")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Send return request" })).toBeNull();
  });

  test("says which record was refused and reloads, keeping the ones that were sent", async () => {
    show();
    await openForm();
    requestReturn
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(Object.assign(new Error("You can return at most 0 of this record"), { status: 409 }));

    choose("Blue Train", 1);
    choose("Kind of Blue", 1);
    send();

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Kind of Blue: You can return at most 0 of this record",
    );
    expect(screen.getByText("Return request sent. A sales manager will review it.")).toBeTruthy();
    await waitFor(() => expect(getReturnOptions).toHaveBeenCalledTimes(2));
  });

  test("the send button is blocked while sending", async () => {
    show();
    await openForm();
    requestReturn.mockReturnValue(new Promise(() => {}));

    choose("Blue Train", 1);
    send();

    expect(screen.getByRole("button", { name: "Sending…" }).disabled).toBe(true);
    expect(requestReturn).toHaveBeenCalledTimes(1);
  });

  test("Close leaves the form without sending anything", async () => {
    show();
    await openForm();

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(screen.getByRole("button", { name: "Return items" })).toBeTruthy();
    expect(requestReturn).not.toHaveBeenCalled();
  });
});
