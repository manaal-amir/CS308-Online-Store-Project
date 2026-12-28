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

  // Keep the collapsed mobile launcher clear of purchase controls as they scroll past.
  useEffect(() => {
    const page = document.querySelector(".cart-page, .checkout-page");
    if (open || !page || !window.matchMedia) return;

    const button = launcher.current;
    const mobile = window.matchMedia("(max-width: 620px)");
    function positionLauncher() {
      if (!mobile.matches) {
        button.style.translate = "";
        return;
      }
      const anchor = button.parentElement.getBoundingClientRect();
      let bottom = anchor.bottom;
      const controls = page.querySelectorAll("a, button, input, select, textarea");
      for (const control of Array.from(controls).reverse()) {
        const rect = control.getBoundingClientRect();
        if (rect.left < anchor.right && rect.right > anchor.left &&
            rect.top < bottom && rect.bottom > bottom - anchor.height) {
          bottom = rect.top - 8;
        }
      }
      button.style.translate = bottom === anchor.bottom ? "" : `0px ${bottom - anchor.bottom}px`;
    }

    const observer = window.ResizeObserver && new ResizeObserver(positionLauncher);
    observer?.observe(page);
    positionLauncher();
    window.addEventListener("scroll", positionLauncher, { passive: true });
    window.addEventListener("resize", positionLauncher);
    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", positionLauncher);
      window.removeEventListener("resize", positionLauncher);
      button.style.translate = "";
    };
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
        aria-label="Support chat"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={open ? closePanel : () => setOpen(true)}
      >
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24"
          fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M5 3h15a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9l-6 4V5a2 2 0 0 1 2-2Z" />
          <path d="M7 9h10M7 13h6" />
        </svg>
        <span>Support chat</span>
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
