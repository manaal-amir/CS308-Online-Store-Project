import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { io } from "socket.io-client";
import SupportChatLauncher from "../../../src/components/layout/supportChatLauncher.jsx";
import AgentChat from "../../../src/components/layout/agentChat.jsx";
import StaffPanel from "../../../src/pages/staffPanel.jsx";
import { clearAuthSession, saveAuthSession } from "../../../src/utils/authSession.js";
import SupportChatMessages from "../../../src/components/layout/supportChatMessages.jsx";

vi.mock("socket.io-client", () => ({ io: vi.fn() }));

const guestToken = "existing-guest-token";
const conversationId = 12;

function message(id, content, senderType = "AGENT") {
  return { id, conversationId, content, senderType };
}

function conversation(messages = [], customerId = null) {
  return Response.json({
    id: conversationId,
    customerId,
    guestToken: customerId === null ? guestToken : null,
    messages,
  });
}

function makeSocket() {
  const listeners = new Map();
  const socket = {
    connected: false,
    connect: vi.fn(),
    disconnect: vi.fn(),
    emit: vi.fn(),
    on(event, listener) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(listener);
    },
    off(event, listener) {
      listeners.get(event)?.delete(listener);
    },
    dispatch(event, payload) {
      if (event === "connect") socket.connected = true;
      if (event === "disconnect") socket.connected = false;
      act(() => listeners.get(event)?.forEach((listener) => listener(payload)));
    },
    listenerCount() {
      return [...listeners.values()].reduce((count, group) => count + group.size, 0);
    },
  };
  return socket;
}

function openChat() {
  render(<SupportChatLauncher />);
  fireEvent.click(screen.getByRole("button", { name: "Support chat" }));
}

beforeEach(() => {
  sessionStorage.setItem("vinyl-support-chat-guest", guestToken);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  clearAuthSession();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function customerData(id, name) {
  return {
    customer: { id, name, lastname: "Lee", email: `${name}@example.com`, homeAddress: "15 Main Street" },
    cart: [], orders: [], wishlist: [],
  };
}

function waitingChat(id) {
  return { id, status: "WAITING", messages: [{ senderType: "GUEST", content: "Help please" }] };
}

test("queue polling removes another agent's claim without disturbing active chats", async () => {
  vi.useFakeTimers();
  const first = makeSocket();
  const second = makeSocket();
  io.mockReturnValueOnce(makeSocket()).mockReturnValueOnce(first).mockReturnValueOnce(second);
  const chats = [12, 13].map((id) => ({ id, status: "ACTIVE", agentId: 3, customerId: null, messages: [] }));
  let waiting = [waitingChat(14)];
  const request = vi.fn(async (url) => Response.json(url.endsWith("/queue") ? waiting : chats));
  vi.stubGlobal("fetch", request);
  await act(async () => { render(<AgentChat token="agent-token" agentId={3} />); });
  first.dispatch("connect");
  second.dispatch("connect");
  const button = (name) => screen.getByRole("button", { name });
  expect(button("Claim chat #14")).toBeVisible();
  fireEvent.click(button("Chat #13"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "My draft" } });
  first.dispatch("new_message", message(1, "Waiting reply", "GUEST"));
  second.dispatch("new_message", { ...message(2, "Current reply", "GUEST"), conversationId: 13 });
  waiting = [];
  await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
  expect(screen.getByText("No waiting chats.")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Claim chat #14" })).toBeNull();
  expect(button("Chat #13")).toHaveAttribute("aria-pressed", "true");
  expect(button("Chat #12")).toHaveAccessibleDescription("1 unread message");
  expect(screen.getByRole("textbox")).toHaveValue("My draft");
  expect(screen.getByRole("log")).toHaveTextContent("Current reply");
  expect(request.mock.calls.map(([url]) => url)).toEqual(["/api/chat/queue", "/api/chat/active", "/api/chat/queue"]);
  expect(io).toHaveBeenCalledTimes(3);
});

test("slow polls never overlap, cannot resurrect a lost claim and stop on logout", async () => {
  vi.useFakeTimers();
  saveAuthSession({ token: "agent", user: { id: 3, role: "SUPPORT_AGENT" } });
  const socket = makeSocket();
  io.mockReturnValue(socket);
  let finish;
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json([waitingChat(12)]))
    .mockResolvedValueOnce(Response.json([]))
    .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }))
    .mockResolvedValueOnce(Response.json({ error: "Already claimed" }, { status: 409 }))
    .mockImplementationOnce(() => new Promise(() => {}));
  vi.stubGlobal("fetch", request);
  await act(async () => { render(<StaffPanel path="/manager/support" />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(12000); });
  expect(request).toHaveBeenCalledTimes(3);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Claim chat #12" })); });
  expect(screen.getByText("Already claimed")).toBeVisible();
  await act(async () => { finish(Response.json([waitingChat(12)])); });
  expect(screen.queryByRole("button", { name: "Claim chat #12" })).toBeNull();
  await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
  const signal = request.mock.calls.at(-1)[1].signal;
  expect(signal.aborted).toBe(false);
  act(() => clearAuthSession());
  expect(signal.aborted).toBe(true);
  expect(socket.disconnect).toHaveBeenCalledOnce();
  await act(async () => { await vi.advanceTimersByTimeAsync(12000); });
  expect(request).toHaveBeenCalledTimes(5);
});

test("the launcher keeps its accessible name when the mobile layout hides the text", () => {
  render(<SupportChatLauncher />);
  const button = screen.getByRole("button", { name: "Support chat" });
  expect(button).toHaveAttribute("aria-label", "Support chat");
  expect(button).toHaveTextContent("Support chat");
  expect(button.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
});

test.each(["cart-page", "checkout-page"])("the mobile launcher clears controls on %s", (page) => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  render(<>
    <main className={page}><button>Continue</button></main>
    <SupportChatLauncher />
  </>);
  const button = screen.getByRole("button", { name: "Support chat" });
  const purchase = screen.getByRole("button", { name: "Continue" });
  vi.spyOn(button.parentElement, "getBoundingClientRect").mockReturnValue({
    left: 8, right: 52, bottom: 792, height: 44,
  });
  const bounds = vi.spyOn(purchase, "getBoundingClientRect");
  bounds.mockReturnValue({ left: 24, right: 360, top: 760, bottom: 804 });
  fireEvent.scroll(window);
  expect(button.style.translate).toBe("0px -40px");
  bounds.mockReturnValue({ left: 24, right: 360, top: 600, bottom: 644 });
  fireEvent.scroll(window);
  expect(button.style.translate).toBe("");
});

test("guest chat never polls the conversation creation endpoint for status", async () => {
  vi.useFakeTimers();
  const socket = makeSocket();
  io.mockReturnValue(socket);
  const request = vi.fn(async () => conversation());
  vi.stubGlobal("fetch", request);
  openChat();
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(socket.connect).toHaveBeenCalledOnce();
  socket.dispatch("connect");
  await act(async () => { await vi.advanceTimersByTimeAsync(16000); });
  expect(request).toHaveBeenCalledTimes(1);
});

test("hiding and reopening an empty guest chat reuses the pending start and sends nothing", async () => {
  let finish;
  const request = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
  vi.stubGlobal("fetch", request);
  const socket = makeSocket();
  io.mockReturnValue(socket);
  openChat();
  fireEvent.click(screen.getByRole("button", { name: "Close chat" }));
  fireEvent.click(screen.getByRole("button", { name: "Support chat" }));
  expect(request).toHaveBeenCalledTimes(1);
  finish(conversation());
  await waitFor(() => expect(socket.connect).toHaveBeenCalledOnce());
  socket.dispatch("connect");
  fireEvent.click(screen.getByRole("button", { name: "Close chat" }));
  expect(socket.emit.mock.calls).toEqual([["join_chat", { conversationId }]]);
  expect(request).toHaveBeenCalledTimes(1);
});

test.each([
  { senderType: "GUEST", content: "First question" },
  { senderType: "CUSTOMER", attachmentUrl: "/uploads/12/photo.jpg" },
])("only lists waiting chats after first customer activity $senderType", async (first) => {
  const socket = makeSocket();
  io.mockReturnValue(socket);
  const waiting = { id: 12, messages: [] };
  vi.stubGlobal("fetch", vi.fn(async (url) => Response.json(url.endsWith("/active") ? [] : [
    waiting, { id: 13, messages: [{ senderType: "AGENT", content: "Hi" }] },
  ])));
  render(<AgentChat token="agent-token" agentId={3} />);
  await screen.findByText("No waiting chats.");
  socket.dispatch("connect");
  waiting.messages.push(first);
  socket.dispatch("chat_activity", { conversationId, message: first });
  expect(await screen.findByRole("button", { name: "Claim chat #12" })).toBeEnabled();
  expect(fetch.mock.calls.some(([url]) => url.startsWith("/uploads/"))).toBe(false);
  socket.dispatch("chat_activity", { conversationId, message: first });
  await waitFor(() => expect(screen.getAllByRole("button", { name: /Claim chat/ })).toHaveLength(1));
});

test.each([null, 7])("agent confirms ending customer %s, handles failure and refreshes without reopening", async (customerId) => {
  const chat = { id: 12, agentId: 3, customerId, status: "ACTIVE", messages: [message(1, "Hello")] };
  const socket = makeSocket();
  io.mockReturnValueOnce(makeSocket()).mockReturnValueOnce(socket).mockImplementation(() => makeSocket());
  let closed = false;
  let fail = true;
  const request = vi.fn(async (url) => {
    if (url.endsWith("/queue")) return Response.json([]);
    if (url.endsWith("/active")) return Response.json(closed ? [] : [chat]);
    if (fail) return Response.json({ error: "Forbidden" }, { status: 403 });
    closed = true;
    return Response.json({ ...chat, status: "CLOSED" });
  });
  vi.stubGlobal("fetch", request);
  vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
  render(<AgentChat token="agent-token" agentId={3} />);
  await waitFor(() => expect(socket.connect).toHaveBeenCalled());
  socket.dispatch("connect");
  if (customerId) socket.dispatch("customer_context", customerData(7, "Sam"));
  const end = screen.getByRole("button", { name: "End Chat" });
  fireEvent.click(end);
  expect(request).toHaveBeenCalledTimes(2);
  fireEvent.click(end);
  expect(await screen.findByText("Forbidden")).toBeVisible();
  expect(screen.getByText("Hello")).toBeVisible();
  expect(details().getByText(customerId ? "Sam Lee" : "Guest")).toBeVisible();
  fail = false;
  fireEvent.click(end);
  expect(screen.getByText("Attach")).toBeDisabled();
  await waitFor(() => expect(screen.queryByRole("log")).toBeNull());
  expect(request).toHaveBeenCalledWith("/api/chat/12/close", expect.objectContaining({
    method: "PATCH", headers: { Authorization: "Bearer agent-token" },
  }));
  expect(screen.queryByRole("complementary")).toBeNull();
  await waitFor(() => expect(socket.disconnect).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByText("Refresh queue"));
  await screen.findByText("No waiting chats.");
  expect(screen.queryByText("Chat #12")).toBeNull();
});

test.each([
  ["guest", "socket"], ["customer", "socket"],
  ["guest", "upload error"], ["customer", "message error"],
])("a closed %s conversation disables sending and allows restart on %s", async (role, source) => {
  const customer = role === "customer";
  if (customer) saveAuthSession({ token: "jwt", user: { id: 7, role: "CUSTOMER" } });
  const first = makeSocket();
  const second = makeSocket();
  io.mockReturnValueOnce(first).mockReturnValueOnce(second);
  const request = vi.fn()
    .mockResolvedValueOnce(conversation([message(1, "Old history")], customer ? 7 : null))
    .mockImplementation(async (url, options) => {
      if (url.endsWith("/attachments")) return Response.json({ error: "This chat is closed" }, { status: 409 });
      return Response.json({ id: 20, customerId: customer ? 7 : null, ...JSON.parse(options.body), messages: [] });
    });
  vi.stubGlobal("fetch", request);
  openChat();
  await screen.findByText("Old history");
  first.dispatch("connect");
  if (source === "socket") {
    const event = { conversationId, closedBy: "AGENT", closedAt: new Date().toISOString() };
    first.dispatch("chat_closed", { ...event, conversationId: 99 });
    expect(screen.getByText("Connected")).toBeVisible();
    first.dispatch("chat_closed", event);
    expect(screen.queryByText("Connected")).toBeNull();
    expect(first.listenerCount()).toBe(0);
    expect(request).toHaveBeenCalledTimes(1);
    expect(first.emit.mock.calls).toEqual([["join_chat", { conversationId }]]);
  } else if (customer) {
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Hello" } });
    fireEvent.click(screen.getByText("Send"));
    first.dispatch("error", { message: "This chat is closed" });
  } else {
    choose(new File(["%PDF-"], "order.pdf", { type: "application/pdf" }));
  }
  await screen.findByText("This conversation has ended.");
  expect(screen.getByText("Send")).toBeDisabled();
  expect(screen.getByText("Attach")).toBeDisabled();
  expect(screen.getByRole("textbox")).toBeDisabled();
  expect(screen.getByText("Old history")).toBeVisible();
  fireEvent.click(screen.getByText("Start new chat"));
  await waitFor(() => expect(second.connect).toHaveBeenCalledOnce());
  second.dispatch("connect");
  expect(second.emit).toHaveBeenCalledWith("join_chat", { conversationId: 20 });
  expect(screen.queryByText("Old history")).toBeNull();
  expect(screen.getByText("Attach")).toBeEnabled();
  const options = request.mock.calls.at(-1)[1];
  if (customer) expect(options.headers.Authorization).toBe("Bearer jwt");
  else expect(JSON.parse(options.body).guestToken).not.toBe(guestToken);
});

test("two agents competing for one chat only get controls for their own assignments", async () => {
  io.mockImplementation(() => makeSocket());
  let owner;
  const request = vi.fn(async (url, options) => {
    const agentId = Number(options.headers.Authorization.split(" ")[1]);
    if (url.endsWith("/queue")) return Response.json([waitingChat(12)]);
    if (url.endsWith("/active")) return Response.json([3, 4].map((id) => ({
      id: id + 20, agentId: id, status: "ACTIVE", customerId: null, messages: [],
    })));
    if (url.endsWith("/claim")) {
      if (owner) return Response.json({ error: "Chat is already claimed or closed" }, { status: 409 });
      owner = agentId;
      return Response.json({ id: 12, agentId, status: "ACTIVE", customerId: null, messages: [] });
    }
    return Response.json({ id: 24, status: "CLOSED" });
  });
  vi.stubGlobal("fetch", request);
  vi.spyOn(window, "confirm").mockReturnValue(true);
  const a = within(render(<AgentChat token="3" agentId={3} />).container);
  const b = within(render(<AgentChat token="4" agentId={4} />).container);
  const buttons = await Promise.all([a, b].map((panel) => panel.findByRole("button", { name: "Claim chat #12" })));
  expect(a.queryByText("Chat #24")).toBeNull();
  expect(b.queryByText("Chat #23")).toBeNull();
  buttons.forEach((button) => fireEvent.click(button));
  expect(await b.findByRole("alert")).toHaveTextContent("already claimed");
  expect(a.getByRole("button", { name: "Chat #12" })).toBeVisible();
  expect(b.queryByText("Chat #12")).toBeNull();
  fireEvent.click(b.getByText("End Chat"));
  await waitFor(() => expect(b.queryByRole("log")).toBeNull());
  expect(request.mock.calls.filter(([url]) => url.endsWith("/close")).map(([url]) => url)).toEqual(["/api/chat/24/close"]);
});

function openQueue(customers) {
  io.mockReturnValueOnce(makeSocket());
  const chats = customers.map((customerId, index) => ({
    id: 12 + index, customerId, guestToken: customerId === null ? guestToken : null,
    status: "ACTIVE", agentId: 3, messages: [],
  }));
  const request = vi.fn().mockResolvedValueOnce(Response.json(
    chats.map(({ id, customerId }) => ({ ...waitingChat(id), customerId })),
  )).mockResolvedValueOnce(Response.json([]));
  const sockets = chats.map((chat) => {
    const socket = makeSocket();
    io.mockReturnValueOnce(socket);
    request.mockResolvedValueOnce(Response.json(chat));
    return socket;
  });
  vi.stubGlobal("fetch", request);
  render(<AgentChat token="agent-token" agentId={3} />);
  return async (id) => {
    fireEvent.click(await screen.findByRole("button", { name: `Claim chat #${id}` }));
    const socket = sockets[id - 12];
    await waitFor(() => expect(socket.connect).toHaveBeenCalled());
    socket.dispatch("connect");
    expect(socket.emit).toHaveBeenCalledWith("join_chat", { conversationId: id });
    return socket;
  };
}

test("counts simultaneous background text and files once per room and clears only the opened chat", async () => {
  mockAttachmentUrls();
  const claim = openQueue([7, null, 8]);
  const customer = await claim(12);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Unsent answer" } });
  const guest = await claim(13);
  const current = await claim(14);
  const button = (id) => screen.getByRole("button", { name: `Chat #${id}` });
  const text = message(5, "Customer question", "CUSTOMER");
  const file = attachment(6, "image/png", "cover.png", "CUSTOMER");
  const guestFile = { ...attachment(7, "application/pdf", "receipt.pdf", "GUEST"),
    conversationId: 13, attachmentUrl: "/uploads/13/receipt.pdf" };
  act(() => {
    customer.dispatch("new_message", text);
    guest.dispatch("new_message", guestFile);
    customer.dispatch("new_message", file);
    guest.dispatch("new_message", guestFile);
    customer.dispatch("new_message", text);
    customer.dispatch("new_message", file);
    customer.dispatch("new_message", message(8, "Agent echo"));
    guest.dispatch("new_message", text);
    current.dispatch("new_message", { ...message(9, "Selected", "CUSTOMER"), conversationId: 14 });
  });
  expect(button(12)).toHaveAccessibleDescription("2 unread messages");
  expect(button(13)).toHaveAccessibleDescription("1 unread message");
  expect(button(14)).not.toHaveAccessibleDescription();
  expect(fetch.mock.calls.some(([url]) => url.startsWith("/uploads/"))).toBe(false);
  fetch.mockImplementation(async () => fileResponse());
  fireEvent.click(button(12));
  expect(button(12)).not.toHaveAccessibleDescription();
  expect(button(13)).toHaveAccessibleDescription("1 unread message");
  expect(screen.getByRole("textbox")).toHaveValue("Unsent answer");
  expect(within(screen.getByRole("log")).getAllByText("Customer question")).toHaveLength(1);
  expect(await screen.findAllByRole("img")).toHaveLength(1);
  fireEvent.click(button(13));
  expect(await screen.findByRole("link", { name: "Download PDF" })).toBeVisible();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:attachment-1");
  customer.dispatch("new_message", file);
  expect(button(12)).not.toHaveAccessibleDescription();
  customer.dispatch("new_message", message(10, "Follow-up", "CUSTOMER"));
  expect(button(12)).toHaveAccessibleDescription("1 unread message");
  vi.spyOn(window, "confirm").mockReturnValue(true);
  fetch.mockResolvedValueOnce(Response.json({ id: 13, status: "CLOSED" }));
  fireEvent.click(screen.getByRole("button", { name: "End Chat" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Chat #13" })).toBeNull());
  await waitFor(() => expect(guest.disconnect).toHaveBeenCalledOnce());
  expect(button(12)).toHaveAttribute("aria-pressed", "true");
  expect(button(12)).not.toHaveAccessibleDescription();
  expect(screen.getByText("Follow-up")).toBeVisible();
  expect(screen.getByRole("textbox")).toHaveValue("Unsent answer");
  expect(customer.connect).toHaveBeenCalledOnce();
});

test("changing agent accounts drops prior sockets, messages, unread counts and drafts", async () => {
  const signIn = (id) => saveAuthSession({ token: `agent-${id}`, user: { id, role: "SUPPORT_AGENT" } });
  signIn(3);
  const background = makeSocket();
  io.mockReturnValueOnce(makeSocket()).mockReturnValueOnce(makeSocket()).mockReturnValueOnce(background)
    .mockImplementation(() => makeSocket());
  vi.stubGlobal("fetch", vi.fn(async (url, options) => {
    if (url.endsWith("/queue")) return Response.json([]);
    const agentId = options.headers.Authorization === "Bearer agent-3" ? 3 : 4;
    return Response.json((agentId === 3 ? [12, 13] : [14]).map((id) => ({
      id, agentId, customerId: null, status: "ACTIVE", messages: [],
    })));
  }));
  render(<StaffPanel path="/manager/support" />);
  await waitFor(() => expect(background.connect).toHaveBeenCalledOnce());
  background.dispatch("connect");
  background.dispatch("new_message", { ...message(12, "Private reply", "GUEST"), conversationId: 13 });
  expect(screen.getByRole("button", { name: "Chat #13" })).toHaveAccessibleDescription("1 unread message");
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Private draft" } });
  act(() => signIn(4));
  await screen.findByRole("button", { name: "Chat #14" });
  expect(background.listenerCount()).toBe(0);
  expect(background.disconnect).toHaveBeenCalledOnce();
  expect(screen.queryByText("Private reply")).toBeNull();
  expect(screen.queryByRole("button", { name: "Chat #13" })).toBeNull();
  expect(screen.getByRole("textbox")).toHaveValue("");
  expect(screen.queryByText(/unread message/)).toBeNull();
});

function details() {
  return within(screen.getByRole("complementary", { name: "Customer details" }));
}

test("shows read-only account, cart, order delivery status and wishlist from the agent socket", async () => {
  const claim = openQueue([7]);
  const socket = await claim(12);
  expect(details().getByRole("status")).toHaveTextContent("Loading customer details");
  socket.dispatch("customer_context", {
    ...customerData(7, "Sam"),
    cart: [{ name: "Discovery", quantity: 2 }],
    orders: [
      { id: 84, status: "IN_TRANSIT", totalPrice: "125.50", createdAt: "2026-11-20T12:00:00Z" },
      { id: 80, status: "DELIVERED", totalPrice: "95.00", createdAt: "2026-11-19T12:00:00Z" },
    ],
    wishlist: [{ name: "Random Access Memories" }],
  });
  for (const text of ["Sam Lee", "Sam@example.com", "15 Main Street", "Discovery × 2", "#84",
    "In transit", "Delivered", "Random Access Memories"]) {
    expect(details().getByText(text)).toBeVisible();
  }
  expect(details().getByText(/20 Nov 2026/)).toHaveTextContent("125,50");
  expect(details().queryByRole("textbox")).toBeNull();
  expect(details().queryByRole("button")).toBeNull();
});

test("switching chats isolates late events and refreshes the selected customer without losing messages", async () => {
  const claim = openQueue([7, 8, null]);
  const first = await claim(12);
  first.dispatch("customer_context", customerData(7, "Sam"));
  for (const text of ["Cart is empty.", "No orders yet.", "Wishlist is empty."]) {
    expect(details().getByText(text)).toBeVisible();
  }
  first.dispatch("new_message", message(9, "Hello", "CUSTOMER"));
  const second = await claim(13);
  expect(screen.queryByText("Sam@example.com")).toBeNull();
  first.dispatch("customer_context", customerData(7, "Late"));
  expect(details().getByRole("status")).toBeVisible();
  second.dispatch("customer_context", customerData(8, "Alex"));
  expect(details().getByText("Alex Lee")).toBeVisible();
  const guest = await claim(14);
  guest.dispatch("customer_context", customerData(8, "Alex"));
  expect(details().getByText("Guest")).toBeVisible();
  expect(screen.queryByText("Alex Lee")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Chat #12" }));
  expect(details().getByRole("status")).toBeVisible();
  expect(screen.queryByText("Late Lee")).toBeNull();
  expect(first.emit.mock.calls.filter(([event]) => event === "join_chat")).toHaveLength(2);
  first.dispatch("customer_context", customerData(7, "Sam"));
  expect(details().getByText("Sam Lee")).toBeVisible();
  expect(screen.getByText("Hello")).toBeVisible();
});

test("rejects mismatched customer data and clears details on connection failure", async () => {
  const claim = openQueue([7]);
  const socket = await claim(12);
  socket.dispatch("customer_context", customerData(8, "Alex"));
  expect(screen.queryByText("Alex Lee")).toBeNull();
  expect(details().getByRole("alert")).toBeVisible();
  fireEvent.click(details().getByRole("button", { name: "Retry details" }));
  socket.dispatch("customer_context", customerData(7, "Sam"));
  expect(details().getByText("Sam Lee")).toBeVisible();
  socket.dispatch("disconnect");
  expect(details().getByRole("alert")).toBeVisible();
  expect(screen.queryByText("Sam Lee")).toBeNull();
  socket.dispatch("connect");
  socket.dispatch("error", { message: "Unauthorized for this chat" });
  expect(details().getByRole("alert")).toBeVisible();
  expect(screen.queryByText("Sam Lee")).toBeNull();
});

test("a silent context lookup failure can be retried without disconnecting the chat", async () => {
  const claim = openQueue([7]);
  const socket = await claim(12);
  vi.useFakeTimers();
  try {
    socket.dispatch("disconnect");
    socket.dispatch("connect");
    act(() => vi.advanceTimersByTime(10000));
    expect(details().getByRole("alert")).toHaveTextContent("Could not load");
    fireEvent.click(details().getByRole("button", { name: "Retry details" }));
    expect(details().getByRole("status")).toBeVisible();
    socket.dispatch("customer_context", customerData(7, "Sam"));
    expect(details().getByText("Sam Lee")).toBeVisible();
    expect(socket.disconnect).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Attach" })).toBeEnabled();
  } finally {
    vi.useRealTimers();
  }
});

test("restores active history, joins the room and merges live messages across queue refreshes", async () => {
  const socket = makeSocket();
  io.mockReturnValueOnce(makeSocket()).mockReturnValueOnce(socket).mockImplementation(() => makeSocket());
  mockAttachmentUrls();
  const first = message(1, "Earlier question", "CUSTOMER");
  const pdf = attachment(2, "application/pdf", "order.pdf", "CUSTOMER");
  const chat = { id: 12, agentId: 3, customerId: 7, status: "ACTIVE", messages: [first, pdf] };
  const request = vi.fn(async (url) => {
    if (url === "/api/chat/queue") return Response.json([waitingChat(12), waitingChat(13)]);
    if (url === pdf.attachmentUrl) return fileResponse();
    if (url === "/api/chat/active") return Response.json([chat, chat]);
    throw new Error("Unexpected request");
  });
  vi.stubGlobal("fetch", request);
  render(<AgentChat token="agent-token" agentId={3} />);
  await waitFor(() => expect(socket.connect).toHaveBeenCalledOnce());
  expect(screen.getAllByRole("button", { name: "Chat #12" })).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Claim chat #12" })).toBeNull();
  expect(screen.getByRole("button", { name: "Claim chat #13" })).toBeEnabled();
  socket.dispatch("connect");
  expect(socket.emit).toHaveBeenCalledWith("join_chat", { conversationId: 12 });
  socket.dispatch("customer_context", customerData(7, "Sam"));
  expect(details().getByText("Sam Lee")).toBeVisible();
  socket.dispatch("new_message", first);
  socket.dispatch("new_message", pdf);
  socket.dispatch("new_message", message(4, "Live reply", "CUSTOMER"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Draft" } });
  chat.messages.push(message(3, "Missed question", "CUSTOMER"));
  fireEvent.click(screen.getByRole("button", { name: "Refresh queue" }));
  await screen.findByText("Missed question");
  expect(screen.getAllByText("Earlier question")).toHaveLength(1);
  expect(screen.getAllByText("Download PDF")).toHaveLength(1);
  expect(screen.getByText("Live reply")).toBeVisible();
  expect(screen.getByRole("textbox")).toHaveValue("Draft");
  expect(socket.connect).toHaveBeenCalledOnce();
  expect(socket.disconnect).not.toHaveBeenCalled();
});

test("active recovery errors leave the queue usable and retry restores a guest chat", async () => {
  io.mockImplementation(() => makeSocket());
  let failed = true;
  vi.stubGlobal("fetch", vi.fn(async (url) => {
    if (url === "/api/chat/queue") return Response.json([waitingChat(13)]);
    if (failed) return new Response(null, { status: 503 });
    return Response.json([{ id: 12, agentId: 3, customerId: null, status: "ACTIVE", messages: [message(1, "Hi", "GUEST")] }]);
  }));
  render(<AgentChat token="agent-token" agentId={3} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not load active chats");
  expect(screen.getByRole("button", { name: "Claim chat #13" })).toBeEnabled();
  failed = false;
  fireEvent.click(screen.getByRole("button", { name: "Refresh queue" }));
  expect(await screen.findByText("Hi")).toBeVisible();
  expect(details().getByText("Guest")).toBeVisible();
});

test("claiming another chat preserves history, drafts and live replies in the first chat", async () => {
  const first = makeSocket();
  const second = makeSocket();
  io.mockReturnValueOnce(makeSocket()).mockReturnValueOnce(first).mockReturnValueOnce(second);
  const history = message(1, "Need help", "GUEST");
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json([waitingChat(12), waitingChat(13)]))
    .mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(Response.json({ id: 12, agentId: 3, customerId: null, status: "ACTIVE", messages: [history] }))
    .mockResolvedValueOnce(Response.json({ id: 13, agentId: 3, customerId: null, status: "ACTIVE", messages: [] }));
  vi.stubGlobal("fetch", request);
  render(<AgentChat token="agent-token" agentId={3} />);
  const claim = await screen.findByRole("button", { name: "Claim chat #12" });
  fireEvent.click(claim);
  expect(claim).toBeDisabled();
  fireEvent.click(claim);
  await waitFor(() => expect(first.connect).toHaveBeenCalled());
  expect(request).toHaveBeenCalledTimes(3);
  expect(screen.queryByRole("button", { name: "Claim chat #12" })).toBeNull();
  first.dispatch("connect");
  first.dispatch("new_message", history);
  const chat = within(screen.getByRole("region", { name: "Conversation #12" }));
  expect(chat.getAllByText("Need help")).toHaveLength(1);
  fireEvent.change(chat.getByRole("textbox"), { target: { value: "Happy to help" } });
  fireEvent.click(screen.getByRole("button", { name: "Claim chat #13" }));
  await waitFor(() => expect(second.connect).toHaveBeenCalled());
  second.dispatch("connect");
  expect(screen.getByText("No waiting chats.")).toBeVisible();
  expect(screen.getByRole("textbox")).toHaveValue("");
  const reply = message(2, "Still here", "GUEST");
  first.dispatch("new_message", reply);
  first.dispatch("new_message", reply);
  expect(screen.getByRole("log")).not.toHaveTextContent("Still here");
  fireEvent.click(screen.getByRole("button", { name: "Chat #12" }));
  expect(chat.getAllByText("Still here")).toHaveLength(1);
  expect(chat.getByRole("textbox")).toHaveValue("Happy to help");
  fireEvent.click(chat.getByRole("button", { name: "Send" }));
  expect(first.emit).toHaveBeenCalledWith("send_message", { conversationId: 12, content: "Happy to help" });
  const echo = message(3, "Happy to help", "AGENT");
  first.dispatch("new_message", echo);
  first.dispatch("new_message", echo);
  expect(chat.getAllByText("Happy to help")).toHaveLength(1);
  expect(chat.getByRole("textbox")).toHaveValue("");
});

test("loads guest history before enabling sending, and displays it in order without duplicates", async () => {
  const socket = makeSocket();
  io.mockReturnValue(socket);
  const earlier = message(1, "Hello", "GUEST");
  const fetchMock = vi.fn(async () => conversation([message(2, "How can I help?"), earlier, earlier]));
  vi.stubGlobal("fetch", fetchMock);

  openChat();
  expect(screen.getByRole("status")).toHaveTextContent("Loading conversation");
  expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();

  const log = screen.getByRole("log", { name: "Messages" });
  await within(log).findByText("How can I help?");
  expect(within(log).getAllByRole("listitem").map((item) => item.textContent))
    .toEqual(["YouHello", "SupportHow can I help?"]);
  expect(fetchMock).toHaveBeenCalledWith("/api/chat", expect.objectContaining({
    method: "POST",
    body: JSON.stringify({ guestToken }),
  }));
  expect(io).toHaveBeenCalledWith(undefined, { auth: { guestToken }, autoConnect: false });
  expect(screen.getByRole("status")).toHaveTextContent("Connecting");
  socket.dispatch("connect");
  expect(socket.emit).toHaveBeenCalledWith("join_chat", { conversationId });
  expect(screen.getByRole("status")).toHaveTextContent("Connected");
});

test("sends once until confirmed and displays incoming messages once, scoped to the conversation", async () => {
  const socket = makeSocket();
  io.mockReturnValue(socket);
  vi.stubGlobal("fetch", vi.fn(async () => conversation()));
  openChat();
  await waitFor(() => expect(socket.connect).toHaveBeenCalled());
  socket.dispatch("connect");

  const input = screen.getByRole("textbox", { name: "Message" });
  fireEvent.change(input, { target: { value: "  Is this in stock?  " } });
  const send = screen.getByRole("button", { name: "Send" });
  fireEvent.click(send);
  fireEvent.submit(input.form);
  expect(socket.emit.mock.calls.filter(([event]) => event === "send_message")).toEqual([
    ["send_message", { conversationId, content: "Is this in stock?" }],
  ]);

  const echo = message(3, "Is this in stock?", "GUEST");
  socket.dispatch("new_message", echo);
  socket.dispatch("new_message", echo);
  socket.dispatch("new_message", message(4, "Yes, it is."));
  socket.dispatch("new_message", { ...message(5, "Other chat"), conversationId: 99 });
  const log = within(screen.getByRole("log"));
  expect(log.getAllByText("Is this in stock?")).toHaveLength(1);
  expect(log.getByText("Yes, it is.")).toBeVisible();
  expect(log.queryByText("Other chat")).toBeNull();
  expect(input).toHaveValue("");
});

test("reports load and connection errors, and cleans up listeners across close and reopen", async () => {
  const first = makeSocket();
  const second = makeSocket();
  io.mockReturnValueOnce(first).mockReturnValueOnce(second);
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockImplementation(async () => conversation()));
  openChat();
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not open support chat");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(first.connect).toHaveBeenCalledTimes(1));
  first.dispatch("connect_error");
  expect(screen.getByRole("status")).toHaveTextContent("Disconnected");
  expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();

  fireEvent.click(screen.getByRole("button", { name: "Close chat" }));
  expect(first.listenerCount()).toBe(0);
  expect(first.disconnect).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Support chat" }));
  await waitFor(() => expect(second.connect).toHaveBeenCalledTimes(1));
  second.dispatch("connect");
  second.dispatch("new_message", message(6, "New session reply"));
  expect(screen.getAllByText("New session reply")).toHaveLength(1);
});

test("reloads messages missed while disconnected without duplicating history", async () => {
  const socket = makeSocket();
  io.mockReturnValue(socket);
  const firstMessage = message(1, "First reply");
  vi.stubGlobal("fetch", vi.fn()
    .mockImplementationOnce(async () => conversation([firstMessage]))
    .mockImplementationOnce(async () => conversation([firstMessage, message(2, "Missed reply")])));
  openChat();
  await screen.findByText("First reply");
  socket.dispatch("connect");
  const listeners = socket.listenerCount();
  socket.dispatch("disconnect");
  expect(screen.getByRole("status")).toHaveTextContent("Disconnected");
  socket.dispatch("connect");

  expect(await screen.findByText("Missed reply")).toBeVisible();
  expect(screen.getAllByText("First reply")).toHaveLength(1);
  expect(socket.listenerCount()).toBe(listeners);
  expect(socket.emit.mock.calls.filter(([event]) => event === "join_chat")).toHaveLength(2);
});

test("keeps a draft available when the server rejects a message", async () => {
  const socket = makeSocket();
  io.mockReturnValue(socket);
  vi.stubGlobal("fetch", vi.fn(async () => conversation()));
  openChat();
  await waitFor(() => expect(socket.connect).toHaveBeenCalled());
  socket.dispatch("connect");

  const input = screen.getByRole("textbox", { name: "Message" });
  fireEvent.change(input, { target: { value: "Please help" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  socket.dispatch("error", { message: "Failed to send message" });

  expect(screen.getByRole("alert")).toHaveTextContent("Failed to send message");
  expect(input).toHaveValue("Please help");
  expect(screen.getByRole("button", { name: "Send" })).toBeEnabled();
});

test("uses the customer token for both history and real-time messaging", async () => {
  saveAuthSession({ token: "customer-token", user: { id: 7, role: "CUSTOMER" } });
  const socket = makeSocket();
  io.mockReturnValue(socket);
  const fetchMock = vi.fn(async () => conversation([message(1, "Customer history", "CUSTOMER")], 7));
  vi.stubGlobal("fetch", fetchMock);
  openChat();

  expect(await screen.findByText("Customer history")).toBeVisible();
  expect(fetchMock).toHaveBeenCalledWith("/api/chat", expect.objectContaining({
    headers: expect.objectContaining({ Authorization: "Bearer customer-token" }),
    body: "{}",
  }));
  expect(io).toHaveBeenCalledWith(undefined, { auth: { token: "customer-token" }, autoConnect: false });
});

test("shows an error instead of opening a guest conversation for a signed-in customer", async () => {
  saveAuthSession({ token: "customer-token", user: { id: 7, role: "CUSTOMER" } });
  const request = vi.fn(async () => Response.json({
    id: conversationId, customerId: null, guestToken: crypto.randomUUID(), status: "WAITING", messages: [],
  }, { status: 201 }));
  vi.stubGlobal("fetch", request);
  openChat();

  expect(await screen.findByRole("alert")).toHaveTextContent("could not start for your account");
  expect(request).toHaveBeenCalledWith("/api/chat", expect.objectContaining({
    headers: expect.objectContaining({ Authorization: "Bearer customer-token" }),
    body: "{}",
  }));
  expect(screen.getByRole("button", { name: "Attach" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  expect(io).not.toHaveBeenCalled();
});

function mockAttachmentUrls() {
  let id = 0;
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = vi.fn(() => `blob:attachment-${++id}`);
    static revokeObjectURL = vi.fn();
  });
}

function fileResponse() {
  return new Response("file bytes");
}

function attachment(id, type, filename, sender) {
  return { ...message(id, null, sender), attachmentType: type, attachmentUrl: `/uploads/12/${filename}` };
}

function openPicker() {
  const picker = screen.getByLabelText("Choose attachment");
  const clicked = vi.fn();
  picker.addEventListener("click", clicked, { once: true });
  const button = screen.getByRole("button", { name: "Attach" });
  expect(button).toBeEnabled();
  fireEvent.click(button);
  expect(clicked).toHaveBeenCalledTimes(1);
  return picker;
}

test("guest startup, socket and multipart upload use the same guest token without account credentials", async () => {
  mockAttachmentUrls();
  sessionStorage.clear();
  const socket = makeSocket();
  io.mockReturnValue(socket);
  const uploaded = attachment(2, "application/pdf", "order.pdf", "GUEST");
  const request = vi.fn().mockImplementationOnce(async (_, options) => Response.json({
    id: conversationId, customerId: null, ...JSON.parse(options.body), status: "WAITING", messages: [],
  }, { status: 201 })).mockResolvedValueOnce(Response.json({ message: uploaded }, { status: 201 }))
    .mockResolvedValueOnce(fileResponse());
  vi.stubGlobal("fetch", request);
  openChat();
  await waitFor(() => expect(socket.connect).toHaveBeenCalled());
  expect(screen.getByRole("button", { name: "Attach" })).toBeDisabled();
  socket.dispatch("connect");
  openPicker();
  socket.dispatch("new_message", message(1, "How can I help?"));
  expect(screen.getByText("How can I help?")).toBeVisible();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "My order" } });
  choose(new File(["%PDF-"], "order.pdf", { type: "application/pdf" }));
  await screen.findByText("Download PDF");
  const auth = JSON.parse(request.mock.calls[0][1].body);
  expect(auth.guestToken).toBeTruthy();
  expect(request.mock.calls[2][0]).toBe(uploaded.attachmentUrl);
  expect(request.mock.calls[2][1].headers).toEqual({ "x-guest-token": auth.guestToken });
  expect(screen.getByText("Download PDF")).toHaveAttribute("download", "order.pdf");
  expect(io).toHaveBeenCalledWith(undefined, { auth, autoConnect: false });
  const [url, options] = request.mock.calls[1];
  expect(url).toBe("/api/chat/12/attachments");
  expect(options.method).toBe("POST");
  expect(options.headers).not.toHaveProperty("Authorization");
  expect(options.body.get("guestToken")).toBe(auth.guestToken);
  expect(options.body.get("file").name).toBe("order.pdf");
  socket.dispatch("new_message", uploaded);
  expect(screen.getAllByText("Download PDF")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(socket.emit).toHaveBeenCalledWith("send_message", { conversationId, content: "My order" });
  socket.dispatch("new_message", message(3, "My order", "GUEST"));
  expect(screen.getByRole("textbox")).toHaveValue("");
  socket.dispatch("disconnect");
  expect(screen.getByRole("button", { name: "Attach" })).toBeDisabled();
});

async function openConnectedChat(role, history = []) {
  mockAttachmentUrls();
  const socket = makeSocket();
  io.mockReturnValue(socket);
  const request = vi.fn(async () => fileResponse());
  vi.stubGlobal("fetch", request);
  if (role === "AGENT") {
    const claimedChat = {
      id: conversationId, status: "ACTIVE", agentId: 3, customerId: null, guestToken, messages: history,
    };
    render(<SupportChatMessages token="token" claimedChat={claimedChat} />);
  } else {
    saveAuthSession({ token: "token", user: { id: 7, role } });
    request.mockResolvedValueOnce(conversation(history, 7));
    openChat();
  }
  await waitFor(() => expect(socket.connect).toHaveBeenCalled());
  expect(screen.getByText("Attach")).toBeDisabled();
  socket.dispatch("connect");
  expect(socket.emit).toHaveBeenCalledWith("join_chat", { conversationId });
  if (history.length) {
    await screen.findByRole("img");
    expect(request).toHaveBeenCalledWith(history[0].attachmentUrl, expect.objectContaining({
      headers: { Authorization: "Bearer token" },
    }));
  }
  request.mockClear();
  return { socket, request };
}

function choose(file) {
  fireEvent.change(openPicker(), { target: { files: [file] } });
}

test.each(["CUSTOMER", "AGENT"])("%s receives history and live files and uploads once", async (role) => {
  const other = role === "AGENT" ? "GUEST" : "AGENT";
  const { socket, request } = await openConnectedChat(role, [attachment(1, "image/png", "cover.png", other)]);
  expect(screen.getByRole("img")).toHaveAttribute("src", "blob:attachment-1");
  const draft = screen.getByRole("textbox");
  fireEvent.change(draft, { target: { value: "Please check this" } });
  const sent = attachment(2, "application/pdf", "receipt.pdf", role);
  let confirm;
  request.mockImplementationOnce(() => new Promise((resolve) => { confirm = resolve; }));
  const file = new File(["%PDF-"], "receipt.pdf", { type: "application/pdf" });
  choose(file);
  expect(screen.getByText("Uploading…")).toBeDisabled();
  fireEvent.click(screen.getByText("Uploading…"));
  expect(request).toHaveBeenCalledTimes(1);
  const [url, options] = request.mock.calls[0];
  expect(url).toBe("/api/chat/12/attachments");
  expect(options.method).toBe("POST");
  expect(options.headers).toEqual({ Authorization: "Bearer token" });
  expect(options.body.has("guestToken")).toBe(false);
  expect(options.body.get("file").name).toBe("receipt.pdf");
  if (role === "AGENT") socket.dispatch("new_message", sent);
  confirm(Response.json({ message: sent }, { status: 201 }));
  await screen.findByText("Attach");
  expect(await screen.findByText("Download PDF")).toHaveAttribute("download", "receipt.pdf");
  socket.dispatch("new_message", sent);
  expect(screen.getByText("Download PDF")).toHaveAttribute("href", "blob:attachment-2");
  expect(draft).toHaveValue("Please check this");
  const video = attachment(3, "video/mp4", "clip.mp4", other);
  socket.dispatch("new_message", video);
  socket.dispatch("new_message", video);
  expect(await screen.findByText("Download video")).toHaveAttribute("download", "clip.mp4");
  expect(screen.getByText("Download video")).toHaveAttribute("href", "blob:attachment-3");
  expect(request.mock.calls.slice(1).map(([url, options]) => [url, options.headers])).toEqual([
    [sent.attachmentUrl, { Authorization: "Bearer token" }],
    [video.attachmentUrl, { Authorization: "Bearer token" }],
  ]);
  fireEvent.click(screen.getByText("Send"));
  expect(socket.emit).toHaveBeenCalledWith("send_message", { conversationId, content: "Please check this" });
  socket.dispatch("new_message", message(4, "Please check this", role));
  expect(draft).toHaveValue("");
});

test.each([
  ["text/plain", 1, "Choose a JPG"],
  ["image/jpeg", 0, "empty"],
  ["image/webp", 5 * 1024 ** 2 + 1, "5 MB"],
  ["application/pdf", 10 * 1024 ** 2 + 1, "10 MB"],
  ["video/webm", 25 * 1024 ** 2 + 1, "25 MB"],
])("blocks invalid %s before upload", async (type, size, error) => {
  const { request } = await openConnectedChat("CUSTOMER");
  choose({ type, size });
  expect(screen.getByRole("alert")).toHaveTextContent(error);
  expect(request).not.toHaveBeenCalled();
});

test("reports server and network failures and allows retrying the same file", async () => {
  const { request } = await openConnectedChat("AGENT");
  request.mockResolvedValueOnce(Response.json({ error: "Invalid file contents" }, { status: 400 }))
    .mockRejectedValueOnce(new TypeError("Network error"))
    .mockResolvedValueOnce(Response.json({ message: attachment(1, "image/gif", "a.gif", "AGENT") }));
  const file = new File(["GIF89a"], "a.gif", { type: "image/gif" });
  choose(file);
  expect(await screen.findByRole("alert")).toHaveTextContent("Invalid file contents");
  choose(file);
  expect(await screen.findByRole("alert")).toHaveTextContent("Upload interrupted");
  expect(screen.queryByRole("img")).toBeNull();
  choose(file);
  expect(await screen.findByRole("img")).toHaveAttribute("src", "blob:attachment-1");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("guest attachment history stays available after closing and is released on restart", async () => {
  mockAttachmentUrls();
  const socket = makeSocket();
  io.mockReturnValueOnce(socket).mockReturnValueOnce(makeSocket());
  const files = [attachment(1, "image/png", "abc.png"), attachment(2, "application/pdf", "def.pdf")];
  const request = vi.fn().mockResolvedValueOnce(conversation(files))
    .mockResolvedValueOnce(fileResponse()).mockResolvedValueOnce(fileResponse())
    .mockImplementationOnce(async (_, options) => Response.json({
      id: 15, messages: [], ...JSON.parse(options.body),
    }));
  vi.stubGlobal("fetch", request);
  openChat();
  const image = await screen.findByRole("img");
  const pdf = await screen.findByRole("link", { name: "Download PDF" });
  expect(image.src).toMatch(/^blob:/);
  expect(image.closest("a").href).toBe(image.src);
  expect(pdf.href).toMatch(/^blob:/);
  expect(pdf.download).toBe("def.pdf");
  expect(pdf).not.toHaveAttribute("target");
  for (const file of files) {
    expect(request).toHaveBeenCalledWith(file.attachmentUrl, expect.objectContaining({
      headers: { "x-guest-token": guestToken },
    }));
  }
  socket.dispatch("connect");
  socket.dispatch("chat_closed", { conversationId });
  expect(screen.getByText("This conversation has ended.")).toBeVisible();
  expect(image).toBeVisible();
  expect(pdf).toBeVisible();
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Start new chat"));
  await waitFor(() => expect(io).toHaveBeenCalledTimes(2));
  expect(URL.revokeObjectURL).toHaveBeenCalledWith(image.src);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith(pdf.href);
  expect(screen.queryByRole("img")).toBeNull();
});

test.each([400, 404, 206, "network"])("attachment error %s hides server details and skips blob conversion", async (status) => {
  const { socket, request } = await openConnectedChat("CUSTOMER");
  const blob = vi.fn();
  if (status === "network") request.mockRejectedValueOnce(new TypeError("private detail"));
  else request.mockResolvedValueOnce({ status, blob, statusText: "private detail" });
  socket.dispatch("new_message", attachment(1, "image/png", "abc.png"));
  expect(await screen.findByText("Attachment unavailable")).toBeVisible();
  expect(screen.queryByText(/private detail/)).toBeNull();
  expect(blob).not.toHaveBeenCalled();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(screen.queryByRole("img")).toBeNull();
});

test("switching customers aborts pending files and logout revokes the new customer's preview", async () => {
  const { socket, request } = await openConnectedChat("CUSTOMER");
  let finish;
  request.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  const file = attachment(1, "image/png", "abc.png");
  socket.dispatch("new_message", file);
  expect(screen.getByText("Loading attachment…")).toBeVisible();
  const signal = request.mock.calls[0][1].signal;
  act(() => saveAuthSession({ token: "second", user: { id: 8, role: "CUSTOMER" } }));
  expect(signal.aborted).toBe(true);
  request.mockResolvedValueOnce(conversation([file], 8));
  fireEvent.click(screen.getByRole("button", { name: "Support chat" }));
  const preview = await screen.findByRole("img");
  expect(request.mock.calls.at(-1)[1].headers).toEqual({ Authorization: "Bearer second" });
  await act(async () => { finish(fileResponse()); });
  expect(URL.createObjectURL).toHaveBeenCalledOnce();
  expect(preview.src).toBe("blob:attachment-1");
  act(() => clearAuthSession());
  expect(screen.queryByRole("img")).toBeNull();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith(preview.src);
});

test("rejects mismatched conversation history and unsafe paths before requesting a file", async () => {
  mockAttachmentUrls();
  io.mockReturnValue(makeSocket());
  const file = attachment(1, "image/png", "abc.png");
  const request = vi.fn().mockResolvedValueOnce(conversation([
    { ...file, conversationId: 13, attachmentUrl: "/uploads/13/abc.png" },
    { ...file, id: 2, attachmentUrl: "/uploads/12/../13/abc.png" },
  ]));
  vi.stubGlobal("fetch", request);
  openChat();
  expect(await screen.findAllByText("Attachment unavailable")).toHaveLength(2);
  expect(request).toHaveBeenCalledOnce();
});

test("leaving an assigned room while its blob is pending discards the late result", async () => {
  mockAttachmentUrls();
  const claim = openQueue([null, null]);
  const first = await claim(12);
  await claim(13);
  first.dispatch("new_message", attachment(1, "image/png", "abc.png", "GUEST"));
  let finish;
  const blob = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
  fetch.mockResolvedValueOnce({ status: 200, blob });
  fireEvent.click(screen.getByRole("button", { name: "Chat #12" }));
  await waitFor(() => expect(blob).toHaveBeenCalledOnce());
  const [path, options] = fetch.mock.calls.at(-1);
  expect(path).toBe("/uploads/12/abc.png");
  expect(options.headers).toEqual({ Authorization: "Bearer agent-token" });
  fireEvent.click(screen.getByRole("button", { name: "Chat #13" }));
  expect(options.signal.aborted).toBe(true);
  await act(async () => { finish(new Blob(["late"], { type: "image/png" })); });
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(screen.queryByRole("img")).toBeNull();
});
