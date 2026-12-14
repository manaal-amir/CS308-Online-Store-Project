import { useEffect, useId, useRef, useState } from "react";
import { getAuthSession, subscribeToAuthSession } from "../../utils/authSession.js";
import "../../styles/supportChatLauncher.css";

function canOpenSupportChat() {
  const session = getAuthSession();
  return !session || session.user.role === "CUSTOMER";
}

export default function SupportChatLauncher() {
  const [available, setAvailable] = useState(canOpenSupportChat);

  useEffect(() => {
    const updateAvailability = () => setAvailable(canOpenSupportChat());
    const unsubscribe = subscribeToAuthSession(updateAvailability);
    updateAvailability();
    return unsubscribe;
  }, []);

  return available ? <SupportChatPanel /> : null;
}

function SupportChatPanel() {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const headingId = useId();
  const launcher = useRef(null);
  const closeButton = useRef(null);

  useEffect(() => {
    if (open) closeButton.current?.focus();
  }, [open]);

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
        <p>Chat messaging is not available yet.</p>
      </section>
    </div>
  );
}
