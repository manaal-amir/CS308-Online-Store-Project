import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { createSupportChatSocket, releaseClosedGuestToken, startSupportChat } from "../../services/supportChatApi.js";
import { AttachButton, ChatAttachment } from "./chatAttachment.jsx";
import CustomerContext from "./customerContext.jsx";

function mergeMessages(current, incoming) {
  const messages = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) {
    if (message.id != null && (message.content?.trim() || message.attachmentUrl)) messages.set(message.id, message);
  }
  return [...messages.values()].sort((a, b) => a.id - b.id);
}

export default function SupportChatMessages({ token, claimedChat, active = true, onUnread, onEnd, endDisabled, ending }) {
  const [ended, setEnded] = useState(false);
  const [context, setContext] = useState(null);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState("");
  const [messages, setMessages] = useState([]);
  const [session, setSession] = useState(null);
  const claimedId = claimedChat?.id;
  const customerId = claimedChat?.customerId;
  const seenIds = useRef(new Set());
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const connection = useRef(null);
  const pending = useRef(null);
  const log = useRef(null);
  const senderType = claimedChat ? "AGENT" : token ? "CUSTOMER" : "GUEST";

  // Read the current selection without reconnecting the room when the agent switches chats.
  const recordIncoming = useEffectEvent((message) => {
    if (!active && claimedChat && (message.senderType === "CUSTOMER" || message.senderType === "GUEST")
      && (message.content?.trim() || message.attachmentUrl)) {
      onUnread?.(message.conversationId);
    }
  });

  function clearPending() {
    clearTimeout(pending.current?.timer);
    pending.current = null;
  }

  function markClosed() {
    releaseClosedGuestToken(connection.current?.guestToken);
    setEnded(true);
    setStatus("closed");
    setContext(null);
    setSending(false);
    setError("");
  }

  function startNewChat() {
    setMessages([]);
    setDraft("");
    setSession(null);
    setStatus("loading");
    setEnded(false);
  }

  // Merge refreshed history without replacing live messages or reconnecting the socket.
  //the merge happens while rendering, as react suggests, the seen ids are a ref so they stay in the effect
  const [mergedChat, setMergedChat] = useState(null);
  if (claimedChat && mergedChat !== claimedChat) {
    setMergedChat(claimedChat);
    setMessages((current) => mergeMessages(current, claimedChat.messages));
  }
  useEffect(() => {
    if (!claimedChat) return;
    for (const message of claimedChat.messages) seenIds.current.add(message.id);
  }, [claimedChat]);

  //a new connection starts from loading, reset while rendering instead of in the effect below
  const connectKey = `${token}:${senderType}:${attempt}:${claimedId}:${customerId}:${ended}`;
  const [connectedKey, setConnectedKey] = useState(connectKey);
  if (connectedKey !== connectKey) {
    setConnectedKey(connectKey);
    if (!ended) {
      setStatus("loading");
      setError("");
    }
  }

  useEffect(() => {
    if (ended) return;
    let disposed = false;
    let cleanupSocket;

    const start = claimedId != null
      ? Promise.resolve({ conversation: { id: claimedId }, auth: { token } })
      : startSupportChat(token);
    start.then(({ conversation, auth }) => {
      if (disposed) return;
      const conversationId = conversation.id;
      setSession({ conversationId, auth });
      const socket = createSupportChatSocket(auth);
      const seen = seenIds.current;
      let connectionCount = 0;
      connection.current = { socket, conversationId, guestToken: auth.guestToken };
      if (claimedId == null) {
        seen.clear();
        for (const message of conversation.messages) seen.add(message.id);
        setMessages(mergeMessages([], conversation.messages));
      }
      setStatus("connecting");

      const listeners = {
        connect() {
          setContext(null);
          socket.emit("join_chat", { conversationId });
          setStatus("connected");
          const currentConnect = ++connectionCount;
          if (currentConnect === 1 || claimedId != null) return;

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
          if (failure?.message === "This chat is closed") {
            markClosed();
            return;
          }
          setContext((current) => current ?? { failed: true });
          clearPending();
          setSending(false);
          setError(failure?.message || "The chat server reported an error.");
        },
        new_message(message) {
          if (disposed || message.conversationId !== conversationId || message.id == null || seen.has(message.id)) return;
          seen.add(message.id);
          recordIncoming(message);
          setMessages((current) => mergeMessages(current, [message]));
          if (pending.current && pending.current.content === message.content && message.senderType === senderType) {
            clearPending();
            setSending(false);
            setDraft("");
          }
        },
      };

      // The agent panel handles its own close response. Customers receive the room event.
      if (claimedId == null) {
        listeners.chat_closed = (event) => {
          if (!disposed && event?.conversationId === conversationId) markClosed();
        };
      }

      // Each claimed conversation has its own socket. The event has no conversation ID.
      if (customerId != null) {
        listeners.customer_context = (data) => {
          if (!socket.connected) return;
          const valid = data?.customer?.id === customerId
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
  }, [token, senderType, attempt, claimedId, customerId, ended]);

  function refreshContext() {
    const current = connection.current;
    if (!current?.socket.connected) return;
    setContext(null);
    current.socket.emit("join_chat", { conversationId: current.conversationId });
  }

  useLayoutEffect(() => {
    if (active && customerId != null) refreshContext();
  }, [active, customerId]);

  useEffect(() => {
    if (active && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages, active]);

  function send(event) {
    event.preventDefault();
    const content = draft.trim();
    const current = connection.current;
    if (ended || ending || !current?.socket.connected || pending.current || !content) return;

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
    closed: "This conversation has ended.",
  }[status];

  const conversation = (
    <>
      {statusText && <p role="status">{statusText}</p>}
      {ended && !claimedChat && <button type="button" onClick={startNewChat}>Start new chat</button>}
      {error && <p role="alert">{error}</p>}
      {(status === "failed" || status === "disconnected") && (
        <button type="button" onClick={() => setAttempt((value) => value + 1)}>Retry</button>
      )}
      <div className="support-chat-log" role="log" aria-label="Messages" ref={log}>
        {messages.length > 0 && (
          <ol>
            {messages.map((message) => (
              <li key={message.id} className={message.senderType === senderType ? "chat-own" : undefined}>
                <strong>{message.senderType === senderType ? "You" : claimedChat ? "Customer" : "Support"}</strong>
                <p>{message.content}</p>
                {active && session && session.auth.token === token && (
                  <ChatAttachment message={message} session={session} />
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
      <form className="support-chat-compose" onSubmit={send}>
        <label>
          Message
          <input value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={2000} disabled={sending || ended || ending} />
        </label>
        <button type="submit" disabled={status !== "connected" || sending || ending || !draft.trim()}>
          {sending ? "Sending…" : "Send"}
        </button>
      </form>
      <AttachButton
        key={ended ? "closed" : session?.conversationId}
        auth={session?.auth}
        conversationId={session?.conversationId}
        disabled={status !== "connected" || ending}
        onClosed={markClosed}
        onSent={(message) => setMessages((current) => mergeMessages(current, [message]))}
      />
    </>
  );

  if (!claimedChat) return conversation;
  return (
    <>
      <section className="support-chat-panel agent-chat" hidden={!active}
        aria-label={`Conversation #${claimedChat.id}`}>
        <header>
          <h2>Chat #{claimedChat.id}</h2>
          {active && onEnd && !ended && (
            <button type="button" disabled={endDisabled} onClick={onEnd}>
              {ending ? "Ending…" : "End Chat"}
            </button>
          )}
        </header>
        {conversation}
      </section>
      {active && !ended && (
        <CustomerContext customerId={claimedChat.customerId} context={context}
          status={status} onRetry={refreshContext} />
      )}
    </>
  );
}
