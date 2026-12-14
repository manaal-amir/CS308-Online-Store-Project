import { useEffect, useState } from "react";
import { claimChat, getChatQueue } from "../../services/supportChatApi.js";
import SupportChatMessages from "./supportChatMessages.jsx";
import "../../styles/supportChatLauncher.css";

export default function AgentChat({ token }) {
  const [queue, setQueue] = useState(null);
  const [claimed, setClaimed] = useState([]);
  const [selected, setSelected] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let disposed = false;
    setLoading(true);
    setError("");
    getChatQueue(token).then((items) => {
      if (!disposed) setQueue(items);
    }).catch(() => {
      if (!disposed) setError("Could not load waiting chats. Please refresh the queue.");
    }).finally(() => {
      if (!disposed) setLoading(false);
    });
    return () => { disposed = true; };
  }, [token, refresh]);

  function removeWaiting(id) {
    setQueue((items) => items.filter((item) => item.id !== id));
  }

  async function claim(id) {
    if (loading || claiming != null) return;
    setClaiming(id);
    setError("");
    try {
      const chat = await claimChat(token, id);
      removeWaiting(id);
      setClaimed((items) => [...items, { id: chat.id, messages: chat.messages }]);
      setSelected(chat.id);
    } catch (failure) {
      if (failure.status === 409 || failure.status === 404) removeWaiting(id);
      setError(failure instanceof TypeError ? "Could not claim this chat. Try again." : failure.message);
    } finally {
      setClaiming(null);
    }
  }

  return (
    <div className="agent-workspace">
      <section className="support-chat-panel agent-chat" aria-label="Chat queue">
        <header>
          <h1>Support chats</h1>
          <button type="button" disabled={loading || claiming != null} onClick={() => setRefresh((n) => n + 1)}>
            Refresh queue
          </button>
        </header>
        {claimed.length > 0 && (
          <div className="agent-active">
            <h2>Active in this session</h2>
            {claimed.map(({ id }) => (
              <button type="button" key={id} aria-pressed={selected === id} onClick={() => setSelected(id)}>
                Chat #{id}
              </button>
            ))}
          </div>
        )}
        <h2>Waiting chats</h2>
        {loading && <p role="status">Loading waiting chats…</p>}
        {error && <p role="alert">{error}</p>}
        {!loading && queue?.length === 0 && <p>No waiting chats.</p>}
        {queue?.map(({ id, customer, messages }) => (
          <div className="agent-queue-row" key={id}>
            <div>
              <strong>#{id} · {customer ? [customer.name, customer.lastname].join(" ") : "Guest"}</strong>
              <p>{messages?.[0]?.content || (messages?.[0]?.attachmentUrl ? "Attachment" : "No messages yet")}</p>
            </div>
            <button type="button" disabled={loading || claiming != null}
              onClick={() => claim(id)} aria-label={`Claim chat #${id}`}>
              {claiming === id ? "Claiming…" : "Claim"}
            </button>
          </div>
        ))}
      </section>
      {/* Keep live conversations mounted because the queue cannot reload claimed history. */}
      {claimed.map((chat) => (
        <section key={chat.id} className="support-chat-panel agent-chat"
          aria-label={`Conversation #${chat.id}`} hidden={selected !== chat.id}>
          <h2>Chat #{chat.id}</h2>
          <SupportChatMessages token={token} claimedChat={chat} />
        </section>
      ))}
    </div>
  );
}
