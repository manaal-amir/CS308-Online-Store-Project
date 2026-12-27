import { useEffect, useState } from "react";
import VinylLogo from "./vinylLogo.jsx";
import { getAuthSession, subscribeToAuthSession } from "../../utils/authSession.js";

//worked out once when the site loads, not on every render
const CURRENT_YEAR = new Date().getFullYear();

//opens the support chat panel that sits on every customer page
function openSupportChat() {
  window.dispatchEvent(new Event("support-chat:open"));
}

export default function Footer() {
  //signing in or out changes the page without a reload, so the footer listens for it
  const [role, setRole] = useState(() => getAuthSession()?.user?.role);
  useEffect(() => subscribeToAuthSession(() => setRole(getAuthSession()?.user?.role)), []);

  //the chat launcher is only there for guests and customers, so staff don't get this link
  const canChat = !role || role === "CUSTOMER";

  return (
    <footer className="vinyl-footer">
      <div className="footer-main">
        <div className="footer-brand">
          <a href="/" className="footer-logo" aria-label="VINYL home">
            <VinylLogo size="large" />
          </a>
          <p>Where Sound Has Soul.</p>
          <p className="footer-blurb">
            Records, record players and accessories for every kind of listener.
          </p>
        </div>

        <nav className="footer-links" aria-label="Footer">
          <div>
            <h2>Shop</h2>
            <a href="/shop">All records</a>
            <a href="/shop?sort=newest">New arrivals</a>
            <a href="/genres">Genres</a>
            <a href="/about">About us</a>
          </div>
          <div>
            <h2>Help</h2>
            {canChat && (
              <button type="button" onClick={openSupportChat}>Chat with us</button>
            )}
            <a href="/orders">Track an order</a>
          </div>
          <div>
            <h2>Account</h2>
            {/*signed in people get their account links instead of sign in and sign up*/}
            {role ? (
              <a href="/profile">My account</a>
            ) : (
              <>
                <a href="/sign-in">Sign in</a>
                <a href="/create-account">Create account</a>
              </>
            )}
            <a href="/wishlist">Wishlist</a>
          </div>
        </nav>
      </div>

      <p className="footer-bottom">
        © {CURRENT_YEAR} VINYL · A CS308 team project at Sabancı University
      </p>
    </footer>
  );
}
