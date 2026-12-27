import { useEffect, useId, useRef, useState } from "react";
import { getAuthSession, subscribeToAuthSession } from "../../utils/authSession.js";
import SupportChatMessages from "./supportChatMessages.jsx";
import "../../styles/supportChatLauncher.css";

export default function SupportChatLauncher() {
  const [session, setSession] = useState(getAuthSession);

  useEffect(() => {
    const updateSession = () => setSession(getAuthSession());
    const unsubscribe = subscribeToAuthSession(updateSession);
    updateSession();
    return unsubscribe;
  }, []);

  if (session && session.user.role !== "CUSTOMER") return null;
  return <SupportChatPanel key={session?.token ?? "guest"} token={session?.token} />;
}

function SupportChatPanel({ token }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const headingId = useId();
  const launcher = useRef(null);
  const closeButton = useRef(null);

  useEffect(() => {
    if (open) closeButton.current?.focus();
  }, [open]);

  //other parts of the page, like the footer's help links, can open the chat with this event
  useEffect(() => {
    function openFromPage() {
      setOpen(true);
    }
    window.addEventListener("support-chat:open", openFromPage);
    return () => window.removeEventListener("support-chat:open", openFromPage);
  }, []);

  function closePanel() {
    setOpen(false);
    launcher.current?.focus();
  }

  function handleKeyDown(event) {
    if (open && event.key === "Escape") {
      event.preventDefault();
      closePanel();
    }
  }

  return (
    <div className="support-chat" onKeyDown={handleKeyDown}>
      <button
        type="button"
        ref={launcher}
        className="support-chat-launcher"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={open ? closePanel : () => setOpen(true)}
      >
        Support chat
      </button>
      <section
        id={panelId}
        aria-labelledby={headingId}
        className="support-chat-panel"
        hidden={!open}
      >
        <header>
          <h2 id={headingId}>Support chat</h2>
          <button type="button" ref={closeButton} onClick={closePanel}>
            Close chat
          </button>
        </header>
        {open && <SupportChatMessages token={token} />}
      </section>
    </div>
  );
}
