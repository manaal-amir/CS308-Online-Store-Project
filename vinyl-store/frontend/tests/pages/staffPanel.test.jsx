import { fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import App from "../../src/App.jsx";
import { saveAuthSession } from "../../src/utils/authSession.js";

vi.mock("socket.io-client", () => ({
  io: () => ({ on() {}, off() {}, connect() {}, disconnect() {} }),
}));

function openManagerPage(path, role) {
  window.history.replaceState(null, "", path);
  if (role) saveAuthSession({ token: "staff-token", user: { id: 1, role } });
  return render(<App />);
}

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

test("product managers can open deliveries directly and see the active menu item", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json([])));
  openManagerPage("/manager/deliveries", "PRODUCT_MANAGER");

  const menu = within(screen.getByRole("navigation", { name: /staff menu/i }));
  expect(menu.queryByRole("link", { name: /overview/i })).toBeNull();
  expect(menu.getByRole("link", { name: /deliveries/i })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("heading", { name: /delivery list/i })).toBeVisible();
  await screen.findByText(/no deliveries match/i);
});

test("product managers can open Catalogue directly and load record options", async () => {
  const fetchMock = vi.fn(async (url) => Response.json(
    url.endsWith("/options")
      ? { categories: [{ id: 12, name: "Vinyl" }], artists: [], genres: [] }
      : [],
  ));
  vi.stubGlobal("fetch", fetchMock);
  openManagerPage("/manager/catalogue", "PRODUCT_MANAGER");

  const menu = within(screen.getByRole("navigation", { name: /staff menu/i }));
  expect(menu.getByRole("link", { name: /catalogue/i })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("heading", { name: /add a record/i })).toBeVisible();
  expect(await screen.findByRole("option", { name: "Vinyl" })).toBeVisible();
  expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/api\/products\/options$/),
    expect.objectContaining({ headers: { Authorization: "Bearer staff-token" } }));
});

test("product managers open Deliveries at /manager", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json([])));
  openManagerPage("/manager", "PRODUCT_MANAGER");
  const menu = within(screen.getByRole("navigation", { name: /staff menu/i }));
  expect(menu.queryByRole("link", { name: /overview/i })).toBeNull();
  expect(menu.getByRole("link", { name: "Deliveries" })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("heading", { name: "Delivery list" })).toBeVisible();
  await screen.findByText(/no deliveries match/i);
});

test("sales managers keep their Overview and Invoices tabs", () => {
  openManagerPage("/manager", "SALES_MANAGER");
  const menu = within(screen.getByRole("navigation", { name: /staff menu/i }));
  expect(menu.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  expect(menu.getByRole("link", { name: "Invoices" })).toHaveAttribute("href", "/manager/invoices");
});

test.each(["/manager", "/manager/support", "/manager/support/"])("agents reach the queue at %s", async (path) => {
  const request = vi.fn(async () => Response.json([]));
  vi.stubGlobal("fetch", request);
  openManagerPage(path, "SUPPORT_AGENT");
  const tab = screen.getByRole("link", { name: "Support chats" });
  expect(tab).toHaveAttribute("href", "/manager/support");
  expect(tab).toHaveAttribute("aria-current", "page");
  expect(screen.getByText(/Loading waiting chats/)).toBeVisible();
  expect(await screen.findByText("No waiting chats.")).toBeVisible();
  expect(request).toHaveBeenCalledWith("/api/chat/queue", expect.objectContaining({
    headers: { Authorization: "Bearer staff-token" },
  }));
  expect(request).toHaveBeenCalledWith("/api/chat/active", expect.objectContaining({
    headers: { Authorization: "Bearer staff-token" },
  }));
});

test.each([null, "CUSTOMER", "SALES_MANAGER", "PRODUCT_MANAGER", "UNKNOWN"])(
  "does not load support chats for %s", (role) => {
    const request = vi.fn();
    vi.stubGlobal("fetch", request);
    openManagerPage("/manager/support", role);
    const main = within(screen.getByRole("main"));
    expect(main.queryByRole("region", { name: "Chat queue" })).toBeNull();
    if (role) expect(main.getByRole("alert")).toBeVisible();
    else expect(main.getByRole("link", { name: "Sign in" })).toBeVisible();
    expect(request).not.toHaveBeenCalled();
  },
);

test("agents can retry the queue and recover from a competing claim", async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(Response.json([
      { id: 8, customer: { name: "Sam", lastname: "Lee" }, messages: [{ senderType: "CUSTOMER", content: "Order help" }] },
      { id: 9, customer: null, messages: [{ senderType: "GUEST", attachmentUrl: "/uploads/9/file.pdf" }] },
    ]))
    .mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(Response.json({ error: "Chat is already claimed or closed" }, { status: 409 }))
    .mockRejectedValueOnce(new TypeError("Network error"));
  vi.stubGlobal("fetch", request);
  openManagerPage("/manager/support", "SUPPORT_AGENT");
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load");
  fireEvent.click(screen.getByRole("button", { name: "Refresh queue" }));
  expect(await screen.findByText(/Sam Lee/)).toBeVisible();
  expect(screen.getByText("Order help")).toBeVisible();
  expect(screen.getByText("Attachment")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Claim chat #8" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("already claimed");
  expect(screen.queryByText("Order help")).toBeNull();
  const remaining = screen.getByRole("button", { name: "Claim chat #9" });
  fireEvent.click(remaining);
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not claim");
  expect(remaining).toBeEnabled();
  expect(screen.queryByRole("textbox", { name: "Message" })).toBeNull();
});

describe.each([
  ["/manager/deliveries", /delivery list/i],
  ["/manager/catalogue", /add a record/i],
])("direct access to %s", (path, protectedHeading) => {
  test.each(["CUSTOMER", "SALES_MANAGER", "SUPPORT_AGENT", "UNKNOWN"])("blocks %s before loading product tools", (role) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    openManagerPage(path, role);
    const main = within(screen.getByRole("main"));
    expect(main.getByRole("alert")).toBeVisible();
    expect(main.queryByRole("heading", { name: protectedHeading })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("prompts signed-out visitors to sign in and preserves the requested page", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    openManagerPage(path);
    const main = within(screen.getByRole("main"));
    const signIn = new URL(main.getByRole("link", { name: /sign in/i }).href);
    expect(signIn.pathname).toBe("/sign-in");
    expect(signIn.searchParams.get("returnTo")).toBe(path);
    expect(main.queryByRole("navigation", { name: /staff menu/i })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
