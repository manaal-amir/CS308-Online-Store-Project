// Tests for the sales manager refund queue (SCRUM-243).
import React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import ManagerReturns from "../../src/pages/managerReturns.jsx";
import App from "../../src/App.jsx";
import StaffPanel from "../../src/pages/staffPanel.jsx";
import { getReturnRequests, reviewReturnRequest } from "../../src/services/returnsApi.js";
import { getAuthSession, saveAuthSession } from "../../src/utils/authSession.js";
import { formatPrice } from "../../src/utils/productFormat.js";

vi.mock("../../src/services/returnsApi.js", () => ({
  getReturnRequests: vi.fn(),
  reviewReturnRequest: vi.fn(),
}));
vi.mock("../../src/components/layout/navBar.jsx", () => ({ default: () => <nav /> }));
vi.mock("../../src/components/layout/footer.jsx", () => ({ default: () => <footer /> }));

const sales = { token: "sm-token", user: { id: 4, email: "sm@example.com", role: "SALES_MANAGER" } };
const product = { token: "pm-token", user: { id: 3, email: "pm@example.com", role: "PRODUCT_MANAGER" } };

const pending = {
  id: 7,
  orderId: 4,
  productName: "L.A. Woman",
  quantity: 1,
  refundAmount: 950,
  reason: "Sleeve arrived torn",
  status: "PENDING",
  requestedAt: "2026-12-10T10:00:00.000Z",
  resolvedAt: null,
  cardLast4: "4242",
  customer: { id: 8, name: "Ada Lovelace", email: "ada@example.com" },
  resolvedBy: null,
};
const second = { ...pending, id: 8, orderId: 5, productName: "Blue Train", reason: null };
const approved = {
  ...pending,
  status: "APPROVED",
  resolvedAt: "2026-12-12T09:00:00.000Z",
  resolvedBy: { id: 4, name: "Selin Yilmaz" },
};

const approveName = "Approve request #7: 1 × L.A. Woman from order #4";
const rejectName = "Reject request #7: 1 × L.A. Woman from order #4";

async function renderQueue(rows = [pending, second], session = sales) {
  saveAuthSession(session);
  getReturnRequests.mockResolvedValue(rows);
  render(<ManagerReturns />);
  await screen.findByRole("list", { name: "Pending return requests" });
}

function failure(status, message) {
  return Object.assign(new Error(message), { status });
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe("the queue", () => {
  test("opens on pending requests and shows what is needed to decide", async () => {
    await renderQueue();

    expect(getReturnRequests).toHaveBeenCalledWith("sm-token", "PENDING", expect.any(AbortSignal));
    const card = within(screen.getByRole("heading", { name: "Request #7 · 1 × L.A. Woman" }).closest("li"));
    expect(card.getByText("Ada Lovelace")).toBeTruthy();
    expect(card.getByText("ada@example.com")).toBeTruthy();
    expect(card.getByText("#4")).toBeTruthy();
    expect(card.getByText(formatPrice(950))).toBeTruthy();
    expect(card.getByText("Card ending 4242")).toBeTruthy();
    expect(card.getByText("Reason: Sleeve arrived torn")).toBeTruthy();
    expect(screen.getByText("No reason given.")).toBeTruthy();
  });

  test("approved requests show who decided and offer no buttons", async () => {
    await renderQueue();
    getReturnRequests.mockResolvedValue([approved]);

    fireEvent.click(screen.getByRole("button", { name: "Approved" }));

    await screen.findByRole("list", { name: "Approved return requests" });
    expect(getReturnRequests).toHaveBeenLastCalledWith("sm-token", "APPROVED", expect.any(AbortSignal));
    expect(screen.getByText("by Selin Yilmaz")).toBeTruthy();
    expect(screen.queryByRole("button", { name: approveName })).toBeNull();
    expect(screen.queryByRole("button", { name: rejectName })).toBeNull();
  });

  test("says when a status has no requests", async () => {
    saveAuthSession(sales);
    getReturnRequests.mockResolvedValue([]);
    render(<ManagerReturns />);

    expect(await screen.findByText("No return requests are waiting for review.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Rejected" }));
    expect(await screen.findByText("No return requests have been rejected yet.")).toBeTruthy();
  });

  test("a load error can be retried by pressing the filter again", async () => {
    saveAuthSession(sales);
    getReturnRequests.mockRejectedValueOnce(new Error("Could not reach the server."));
    render(<ManagerReturns />);
    expect((await screen.findByRole("alert")).textContent).toBe("Could not reach the server.");

    getReturnRequests.mockResolvedValue([pending]);
    fireEvent.click(screen.getByRole("button", { name: "Pending" }));

    expect(await screen.findByRole("heading", { name: "Request #7 · 1 × L.A. Woman" })).toBeTruthy();
  });

  test("an expired login is cleared", async () => {
    saveAuthSession(sales);
    getReturnRequests.mockRejectedValue(failure(401, "Token expired"));
    render(<ManagerReturns />);

    await waitFor(() => expect(getAuthSession()).toBeNull());
  });

  test("other roles are turned away without a request", () => {
    saveAuthSession(product);
    render(<ManagerReturns />);

    expect(screen.getByRole("alert").textContent).toBe(
      "Only sales managers can review return requests.",
    );
    expect(screen.queryByRole("group", { name: "Show requests by status" })).toBeNull();
    expect(getReturnRequests).not.toHaveBeenCalled();
  });
});

describe("telling requests apart", () => {
  test("two requests for the same record get different headings and button names", async () => {
    await renderQueue([pending, { ...pending, id: 9, reason: "Changed my mind" }]);

    expect(screen.getByRole("heading", { name: "Request #7 · 1 × L.A. Woman" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Request #9 · 1 × L.A. Woman" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Approve request #7: 1 × L.A. Woman from order #4" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Approve request #9: 1 × L.A. Woman from order #4" })).toBeTruthy();
  });

  test("a live region says how many requests are shown, and updates after a decision", async () => {
    await renderQueue();
    expect(screen.getByText("2 pending requests").getAttribute("role")).toBe("status");
    reviewReturnRequest.mockResolvedValue({ ...approved, emailSent: true });

    fireEvent.click(screen.getByRole("button", { name: approveName }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, approve" }));

    expect(await screen.findByText("1 pending request")).toBeTruthy();
  });
});

describe("deciding", () => {
  test("approving asks first, then removes the request and reports the refund", async () => {
    await renderQueue();
    reviewReturnRequest.mockResolvedValue({ ...approved, emailSent: true });

    fireEvent.click(screen.getByRole("button", { name: approveName }));
    expect(screen.getByText(`Refund ${formatPrice(950)} to Ada Lovelace and put 1 back in stock?`)).toBeTruthy();
    expect(reviewReturnRequest).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Yes, approve" }));

    await screen.findByText(/Approved the return of 1 × L\.A\. Woman/);
    expect(reviewReturnRequest).toHaveBeenCalledWith("sm-token", 7, "APPROVED");
    expect(screen.queryByRole("heading", { name: "Request #7 · 1 × L.A. Woman" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Request #8 · 1 × Blue Train" })).toBeTruthy();
  });

  test("warns when the refund email could not be sent", async () => {
    await renderQueue([pending]);
    reviewReturnRequest.mockResolvedValue({ ...approved, emailSent: false });

    fireEvent.click(screen.getByRole("button", { name: approveName }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, approve" }));

    expect(
      await screen.findByText(
        `Approved the return of 1 × L.A. Woman: ${formatPrice(950)} refunded. The email to the customer could not be sent.`,
      ),
    ).toBeTruthy();
  });

  test("rejecting sends REJECTED", async () => {
    await renderQueue([pending]);
    reviewReturnRequest.mockResolvedValue({ ...pending, status: "REJECTED" });

    fireEvent.click(screen.getByRole("button", { name: rejectName }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, reject" }));

    expect(await screen.findByText("Rejected the return of 1 × L.A. Woman.")).toBeTruthy();
    expect(reviewReturnRequest).toHaveBeenCalledWith("sm-token", 7, "REJECTED");
    expect(screen.getByText("No return requests are waiting for review.")).toBeTruthy();
  });

  test("focus moves to the result message once the request is decided", async () => {
    await renderQueue();
    reviewReturnRequest.mockResolvedValue({ ...approved, emailSent: true });

    fireEvent.click(screen.getByRole("button", { name: approveName }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, approve" }));

    const message = await screen.findByText(/Approved the return of 1 × L\.A\. Woman/);
    await waitFor(() => expect(document.activeElement).toBe(message));
  });

  test("Escape cancels the confirm step and focus goes back to the button", async () => {
    await renderQueue([pending]);

    fireEvent.click(screen.getByRole("button", { name: rejectName }));
    fireEvent.keyDown(screen.getByRole("button", { name: "Yes, reject" }), { key: "Escape" });

    expect(reviewReturnRequest).not.toHaveBeenCalled();
    const reject = screen.getByRole("button", { name: rejectName });
    await waitFor(() => expect(document.activeElement).toBe(reject));
  });

  test("Cancel also gives focus back to the button that was pressed", async () => {
    await renderQueue([pending]);

    fireEvent.click(screen.getByRole("button", { name: approveName }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    const approve = screen.getByRole("button", { name: approveName });
    await waitFor(() => expect(document.activeElement).toBe(approve));
  });

  test("Escape does nothing while the decision is being saved", async () => {
    await renderQueue([pending]);
    reviewReturnRequest.mockReturnValue(new Promise(() => {}));

    fireEvent.click(screen.getByRole("button", { name: approveName }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, approve" }));
    fireEvent.keyDown(screen.getByRole("button", { name: "Saving…" }), { key: "Escape" });

    expect(screen.getByRole("button", { name: "Saving…" })).toBeTruthy();
  });

  test("the list is marked busy while saving", async () => {
    await renderQueue([pending]);
    reviewReturnRequest.mockReturnValue(new Promise(() => {}));
    const list = screen.getByRole("list", { name: "Pending return requests" });
    expect(list.getAttribute("aria-busy")).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: approveName }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, approve" }));

    expect(list.getAttribute("aria-busy")).toBe("true");
  });

  test("a failed decision gives focus back to the button so it can be tried again", async () => {
    await renderQueue([pending]);
    reviewReturnRequest.mockRejectedValue(failure(500, "Something went wrong"));

    fireEvent.click(screen.getByRole("button", { name: rejectName }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, reject" }));

    await screen.findByRole("alert");
    const reject = screen.getByRole("button", { name: rejectName });
    await waitFor(() => expect(document.activeElement).toBe(reject));
  });

  test("Cancel sends nothing and brings the buttons back", async () => {
    await renderQueue([pending]);

    fireEvent.click(screen.getByRole("button", { name: approveName }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(reviewReturnRequest).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: approveName })).toBeTruthy();
  });

  test("buttons are locked while the decision is being saved", async () => {
    await renderQueue();
    let finish;
    reviewReturnRequest.mockReturnValue(new Promise((resolve) => { finish = resolve; }));

    fireEvent.click(screen.getByRole("button", { name: approveName }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, approve" }));

    expect(screen.getByRole("button", { name: "Saving…" }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Rejected" }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Approve request #8: 1 × Blue Train from order #5" }).disabled).toBe(true);
    finish({ ...approved, emailSent: true });
    await screen.findByText(/Approved the return/);
    expect(screen.getByRole("button", { name: "Rejected" }).disabled).toBe(false);
  });

  test("when someone else already decided, the reason is shown and the queue reloads", async () => {
    await renderQueue();
    reviewReturnRequest.mockRejectedValue(
      failure(409, "This return request was already reviewed, it is APPROVED"),
    );
    getReturnRequests.mockResolvedValue([second]);

    fireEvent.click(screen.getByRole("button", { name: approveName }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, approve" }));

    expect((await screen.findByRole("alert")).textContent).toMatch(/already reviewed/);
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Request #7 · 1 × L.A. Woman" })).toBeNull());
    expect(getReturnRequests).toHaveBeenCalledTimes(2);
  });

  test("a server failure keeps the request so it can be tried again", async () => {
    await renderQueue([pending]);
    reviewReturnRequest.mockRejectedValue(failure(500, "Something went wrong"));

    fireEvent.click(screen.getByRole("button", { name: rejectName }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, reject" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Something went wrong");
    expect(screen.getByRole("button", { name: rejectName }).disabled).toBe(false);
    expect(getReturnRequests).toHaveBeenCalledTimes(1);
  });
});

describe("staff panel tab", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/");
  });

  test("/manager/returns opens the queue inside the staff panel", async () => {
    saveAuthSession(sales);
    getReturnRequests.mockResolvedValue([pending]);
    window.history.replaceState(null, "", "/manager/returns");
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Request #7 · 1 × L.A. Woman" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Returns" }).getAttribute("aria-current")).toBe("page");
  });

  test("sales managers get a Returns tab", () => {
    saveAuthSession(sales);
    render(<StaffPanel path="/manager/returns"><p>queue</p></StaffPanel>);

    const tab = screen.getByRole("link", { name: "Returns" });
    expect(tab.getAttribute("href")).toBe("/manager/returns");
    expect(tab.getAttribute("aria-current")).toBe("page");
    expect(screen.getByText("queue")).toBeTruthy();
  });

  test("product managers do not", () => {
    saveAuthSession(product);
    render(<StaffPanel path="/manager/returns"><p>queue</p></StaffPanel>);

    expect(screen.queryByRole("link", { name: "Returns" })).toBeNull();
    expect(screen.queryByText("queue")).toBeNull();
  });
});
