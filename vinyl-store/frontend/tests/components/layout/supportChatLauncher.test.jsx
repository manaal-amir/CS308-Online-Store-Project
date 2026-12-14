import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { io } from "socket.io-client";
import SupportChatLauncher from "../../../src/components/layout/supportChatLauncher.jsx";
import AgentChat from "../../../src/components/layout/agentChat.jsx";
import { clearAuthSession, saveAuthSession } from "../../../src/utils/authSession.js";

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
  clearAuthSession();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

test("claiming another chat preserves history, drafts and live replies in the first chat", async () => {
  const first = makeSocket();
  const second = makeSocket();
  io.mockReturnValueOnce(first).mockReturnValueOnce(second);
  const history = message(1, "Need help", "GUEST");
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json([{ id: 12 }, { id: 13 }]))
    .mockResolvedValueOnce(Response.json({ id: 12, status: "ACTIVE", messages: [history] }))
    .mockResolvedValueOnce(Response.json({ id: 13, status: "ACTIVE", messages: [] }));
  vi.stubGlobal("fetch", request);
  render(<AgentChat token="agent-token" />);
  const claim = await screen.findByRole("button", { name: "Claim chat #12" });
  fireEvent.click(claim);
  expect(claim).toBeDisabled();
  fireEvent.click(claim);
  await waitFor(() => expect(first.connect).toHaveBeenCalled());
  expect(request).toHaveBeenCalledTimes(2);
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
  vi.stubGlobal("fetch", vi.fn(async () => conversation()));
  openChat();

  expect(await screen.findByRole("alert")).toHaveTextContent("could not start for your account");
  expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  expect(io).not.toHaveBeenCalled();
});
