import { useEffect, useRef, useState } from "react";
import { claimChat, closeChat, createSupportChatSocket, getActiveChats, getChatQueue } from "../../services/supportChatApi.js";
import SupportChatMessages from "./supportChatMessages.jsx";
import "../../styles/supportChatLauncher.css";

function conversation({ id, customerId, messages }) {
  return { id, customerId, messages };
}

function hasCustomerMessage({ messages }) {
  return messages?.some(({ senderType, content, attachmentUrl }) =>
    (senderType === "CUSTOMER" || senderType === "GUEST") && (content?.trim() || attachmentUrl));
}

export default function AgentChat({ token, agentId }) {
  const [queue, setQueue] = useState(null);
  const queueRevision = useRef(0);
  const [claimed, setClaimed] = useState([]);
  const [selected, setSelected] = useState(null);
  const [unread, setUnread] = useState({});
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(null);
  const [ending, setEnding] = useState(false);
  const [queueError, setQueueError] = useState("");
  const [error, setError] = useState("");

  function markUnread(id) {
    setUnread((counts) => ({ ...counts, [id]: (counts[id] ?? 0) + 1 }));
  }

  // Automatic selection after a close or refresh also opens the conversation.
  //the open chat and closed chats lose their unread count, done while rendering as react suggests
  const [countedFor, setCountedFor] = useState({ selected, claimed });
  if (countedFor.selected !== selected || countedFor.claimed !== claimed) {
    setCountedFor({ selected, claimed });
    setUnread((counts) => {
      const remaining = {};
      for (const { id } of claimed) {
        if (id !== selected && counts[id]) remaining[id] = counts[id];
      }
      return remaining;
    });
  }

  //a refresh loads everything again, so the loading state is reset while rendering
  const loadKey = `${token}:${agentId}:${refresh}`;
  const [loadedKey, setLoadedKey] = useState(loadKey);
  if (loadedKey !== loadKey) {
    setLoadedKey(loadKey);
    setLoading(true);
    setError("");
  }

  useEffect(() => {
    let disposed = false;
    const controller = new AbortController();
    let fetching = false;
    let activityPending = false;
    async function loadWaiting() {
      if (disposed || fetching) return;
      fetching = true;
      const revision = queueRevision.current;
      try {
        const items = await getChatQueue(token, controller.signal);
        if (disposed || revision !== queueRevision.current || activityPending) return;
        setQueue(items.filter(hasCustomerMessage));
        setQueueError("");
      } catch {
        if (!disposed && revision === queueRevision.current && !activityPending) {
          setQueueError("Could not load waiting chats. Please refresh the queue.");
        }
      } finally {
        fetching = false;
        if (activityPending && !disposed) {
          activityPending = false;
          loadWaiting();
        }
      }
    }

    function onActivity() {
      if (fetching) activityPending = true;
      else loadWaiting();
    }

    // Activity also covers already claimed rooms. Only the queue determines what is waiting.
    const socket = createSupportChatSocket({ token });
    socket.on("chat_activity", onActivity);
    let connectedOnce = false;
    function onConnect() {
      if (connectedOnce) onActivity();
      connectedOnce = true;
    }
    socket.on("connect", onConnect);
    socket.connect();
    const poll = setInterval(loadWaiting, 4000);
    Promise.allSettled([loadWaiting(), getActiveChats(token)]).then(([, active]) => {
      if (disposed) return;
      if (active.status === "fulfilled" && Array.isArray(active.value)) {
        const chats = new Map(active.value
          .filter((chat) => chat.status === "ACTIVE" && chat.agentId === agentId)
          .map((chat) => [chat.id, conversation(chat)]));
        setClaimed([...chats.values()]);
        setSelected((id) => chats.has(id) ? id : chats.keys().next().value ?? null);
      } else {
        setError("Could not load active chats. Please refresh the queue.");
      }
      setLoading(false);
    });
    return () => {
      disposed = true;
      clearInterval(poll);
      controller.abort();
      socket.off("chat_activity", onActivity);
      socket.off("connect", onConnect);
      socket.disconnect();
    };
  }, [token, agentId, refresh]);

  function removeWaiting(id) {
    // Ignore queue snapshots started before this claim, conflict or closure.
    queueRevision.current += 1;
    setQueue((items) => items?.filter((item) => item.id !== id));
  }

  async function claim(id) {
    if (loading || claiming != null) return;
    setClaiming(id);
    setError("");
    try {
      const chat = await claimChat(token, id);
      removeWaiting(id);
      if (chat.id !== id || chat.agentId !== agentId || chat.status !== "ACTIVE") {
        throw new Error("Could not confirm this chat was assigned to you.");
      }
      setClaimed((items) => [...items, conversation(chat)]);
      setSelected(chat.id);
    } catch (failure) {
      if (failure.status === 409 || failure.status === 404) removeWaiting(id);
      setError(failure instanceof TypeError ? "Could not claim this chat. Try again." : failure.message);
    } finally {
      setClaiming(null);
    }
  }

  const busy = loading || claiming != null || ending;

  async function endChat() {
    if (busy || selected == null || !window.confirm(`End chat #${selected}? The conversation history will be kept.`)) return;
    setEnding(true);
    setError("");
    try {
      await closeChat(token, selected);
      removeWaiting(selected);
      const remaining = claimed.filter(({ id }) => id !== selected);
      setClaimed(remaining);
      setSelected(remaining[0]?.id ?? null);
    } catch (failure) {
      setError(failure instanceof TypeError ? "Could not end chat. Try again." : failure.message);
    } finally {
      setEnding(false);
    }
  }

  const activeIds = new Set(claimed.map(({ id }) => id));
  const waitingChats = queue?.filter(({ id }) => !activeIds.has(id));

  return (
    <div className="agent-workspace">
      <section className="support-chat-panel agent-chat" aria-label="Chat queue">
        <header>
          <h1>Support chats</h1>
          <button type="button" disabled={busy} onClick={() => setRefresh((n) => n + 1)}>
            Refresh queue
          </button>
        </header>
        {claimed.length > 0 && (
          <div className="agent-active">
            <h2>Active chats</h2>
            {claimed.map(({ id }) => (
              <button type="button" key={id} disabled={ending} aria-pressed={selected === id}
                aria-label={`Chat #${id}`} aria-describedby={unread[id] ? `unread-${id}` : undefined}
                onClick={() => setSelected(id)}>
                Chat #{id}
                {selected !== id && unread[id] > 0 && (
                  <span className="agent-unread" role="status">
                    <span aria-hidden="true">{unread[id]}</span>
                    <span className="sr-only" id={`unread-${id}`}>
                      {unread[id]} unread {unread[id] === 1 ? "message" : "messages"}
                    </span>
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
        <h2>Waiting chats</h2>
        {loading && <p role="status">Loading waiting chats…</p>}
        {error && <p role="alert">{error}</p>}
        {queueError && <p role="alert">{queueError}</p>}
        {!loading && waitingChats?.length === 0 && <p>No waiting chats.</p>}
        {waitingChats?.map(({ id, customer, messages }) => (
          <div className="agent-queue-row" key={id}>
            <div>
              <strong>#{id} · {customer ? [customer.name, customer.lastname].join(" ") : "Guest"}</strong>
              <p>{messages?.[0]?.content || (messages?.[0]?.attachmentUrl ? "Attachment" : "No messages yet")}</p>
            </div>
            <button type="button" disabled={busy}
              onClick={() => claim(id)} aria-label={`Claim chat #${id}`}>
              {claiming === id ? "Claiming…" : "Claim"}
            </button>
          </div>
        ))}
      </section>
      {/* Keep sockets and unsent drafts alive when switching conversations. */}
      {claimed.map((chat) => (
        <SupportChatMessages key={chat.id} token={token} claimedChat={chat} active={selected === chat.id}
          onUnread={markUnread} onEnd={endChat} endDisabled={busy} ending={ending && selected === chat.id} />
      ))}
    </div>
  );
}
