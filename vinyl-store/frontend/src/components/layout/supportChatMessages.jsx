import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createSupportChatSocket, startSupportChat } from "../../services/supportChatApi.js";
import { AttachButton, ChatAttachment } from "./chatAttachment.jsx";
import CustomerContext from "./customerContext.jsx";

function mergeMessages(current, incoming) {
  const messages = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) {
    if (message.id != null && (message.content?.trim() || message.attachmentUrl)) messages.set(message.id, message);
  }
  return [...messages.values()].sort((a, b) => a.id - b.id);
}

export default function SupportChatMessages({ token, claimedChat, active = true }) {
  const [context, setContext] = useState(null);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState("");
  const [messages, setMessages] = useState([]);
  const [chatId, setChatId] = useState(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const connection = useRef(null);
  const pending = useRef(null);
  const log = useRef(null);
  const senderType = claimedChat ? "AGENT" : token ? "CUSTOMER" : "GUEST";

  function clearPending() {
    clearTimeout(pending.current?.timer);
    pending.current = null;
  }

  useEffect(() => {
    let disposed = false;
    let cleanupSocket;
    setStatus("loading");
    setError("");

    const start = claimedChat
      ? Promise.resolve({ conversation: claimedChat, auth: { token } })
      : startSupportChat(token);
    start.then(({ conversation, auth }) => {
      if (disposed) return;
      const conversationId = conversation.id;
      setChatId(conversationId);
      const socket = createSupportChatSocket(auth);
      const seen = new Set(conversation.messages.map(({ id }) => id));
      let connectionCount = 0;
      connection.current = { socket, conversationId };
      setMessages((current) => mergeMessages(claimedChat ? current : [], conversation.messages));
      setStatus("connecting");

      const listeners = {
        connect() {
          setContext(null);
          socket.emit("join_chat", { conversationId });
          setStatus("connected");
          const currentConnect = ++connectionCount;
          if (currentConnect === 1 || claimedChat) return;

          startSupportChat(token).then(({ conversation: refreshed }) => {
            if (disposed || !socket.connected || currentConnect !== connectionCount) return;
            if (refreshed.id !== conversationId) {
              socket.disconnect();
              setStatus("failed");
              setError("This conversation has ended. Retry to open a new chat.");
              return;
            }
            for (const message of refreshed.messages) seen.add(message.id);
            setMessages((current) => mergeMessages(current, refreshed.messages));
          }).catch(() => {
            if (!disposed && socket.connected && currentConnect === connectionCount) {
              setError("Could not refresh chat history. Reopen chat to try again.");
            }
          });
        },
        disconnect() {
          setContext(null);
          setStatus("disconnected");
          if (pending.current) {
            clearPending();
            setSending(false);
            setError("Delivery could not be confirmed. Reopen chat to check your history before resending.");
          }
        },
        connect_error() {
          setStatus("disconnected");
        },
        error(failure) {
          setContext((current) => current ?? { failed: true });
          clearPending();
          setSending(false);
          setError(failure?.message || "The chat server reported an error.");
        },
        new_message(message) {
          if (message.conversationId !== conversationId || message.id == null || seen.has(message.id)) return;
          seen.add(message.id);
          setMessages((current) => mergeMessages(current, [message]));
          if (pending.current && pending.current.content === message.content && message.senderType === senderType) {
            clearPending();
            setSending(false);
            setDraft("");
          }
        },
      };

      // Each claimed conversation has its own socket. The event has no conversation ID.
      if (claimedChat?.customerId != null) {
        listeners.customer_context = (data) => {
          if (!socket.connected) return;
          const valid = data?.customer?.id === claimedChat.customerId
            && Array.isArray(data.cart) && Array.isArray(data.orders) && Array.isArray(data.wishlist);
          setContext(valid ? data : { failed: true });
        };
      }
      for (const [event, listener] of Object.entries(listeners)) socket.on(event, listener);
      cleanupSocket = () => {
        for (const [event, listener] of Object.entries(listeners)) socket.off(event, listener);
        socket.disconnect();
      };
      socket.connect();
    }).catch((failure) => {
      if (disposed) return;
      setError(failure.message || "Could not open support chat.");
      setStatus("failed");
    });

    return () => {
      disposed = true;
      clearPending();
      connection.current = null;
      cleanupSocket?.();
    };
  }, [token, senderType, attempt, claimedChat]);

  function refreshContext() {
    const current = connection.current;
    if (!current?.socket.connected) return;
    setContext(null);
    current.socket.emit("join_chat", { conversationId: current.conversationId });
  }

  useLayoutEffect(() => {
    if (active && claimedChat?.customerId != null) refreshContext();
  }, [active, claimedChat]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages]);

  function send(event) {
    event.preventDefault();
    const content = draft.trim();
    const current = connection.current;
    if (!current?.socket.connected || pending.current || !content) return;

    setSending(true);
    setError("");
    const timer = setTimeout(() => {
      clearPending();
      setSending(false);
      setError("Delivery could not be confirmed. Reopen chat to check your history before resending.");
    }, 10000);
    pending.current = { content, timer };
    current.socket.emit("send_message", { conversationId: current.conversationId, content });
  }

  const statusText = {
    loading: "Loading conversation…",
    connecting: "Connecting to support…",
    connected: "Connected",
    disconnected: "Disconnected from support.",
  }[status];

  const conversation = (
    <>
      {statusText && <p role="status">{statusText}</p>}
      {error && <p role="alert">{error}</p>}
      {(status === "failed" || status === "disconnected") && (
        <button type="button" onClick={() => setAttempt((value) => value + 1)}>Retry</button>
      )}
      <div className="support-chat-log" role="log" aria-label="Messages" ref={log}>
        {messages.length > 0 && (
          <ol>
            {messages.map((message) => (
              <li key={message.id}>
                <strong>{message.senderType === senderType ? "You" : claimedChat ? "Customer" : "Support"}</strong>
                <p>{message.content}</p>
                <ChatAttachment message={message} />
              </li>
            ))}
          </ol>
        )}
      </div>
      <form className="support-chat-compose" onSubmit={send}>
        <label>
          Message
          <input value={draft} onChange={(event) => setDraft(event.target.value)} disabled={sending} />
        </label>
        <button type="submit" disabled={status !== "connected" || sending || !draft.trim()}>
          {sending ? "Sending…" : "Send"}
        </button>
      </form>
      <AttachButton
        token={token}
        conversationId={chatId}
        disabled={status !== "connected"}
        onSent={(message) => setMessages((current) => mergeMessages(current, [message]))}
      />
    </>
  );

  if (!claimedChat) return conversation;
  return (
    <>
      <section className="support-chat-panel agent-chat" hidden={!active}
        aria-label={`Conversation #${claimedChat.id}`}>
        <h2>Chat #{claimedChat.id}</h2>
        {conversation}
      </section>
      {active && (
        <CustomerContext customerId={claimedChat.customerId} context={context}
          status={status} onRetry={refreshContext} />
      )}
    </>
  );
}
