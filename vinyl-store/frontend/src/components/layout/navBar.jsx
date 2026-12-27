
import { useEffect, useRef, useState } from "react";
import useCart from "../../hooks/useCart.js";

export default function NavBar() {
  const { items: cartItems, canUseCart } = useCart();

  const cartCount = cartItems.reduce(
    (total, item) => total + Number(item.quantity || 0),
    0
  );

  const [open, setOpen] = useState(false);
  const searchInput = useRef(null);
  const menuButton = useRef(null);

  // Escape closes the mobile menu and puts focus back on the button that opened it.
  useEffect(() => {
    if (!open) return undefined;

    function handleKeyDown(event) {
      if (event.key !== "Escape") return;
      setOpen(false);
      menuButton.current?.focus();
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  // Moves keyboard focus past the navbar to the page's own content.
  function skipToContent(event) {
    const main = document.querySelector("main");
    if (!main) return;
    event.preventDefault();
    main.setAttribute("tabindex", "-1");
    main.focus();
  }

  const [query, setQuery] = useState(() =>
    new URLSearchParams(window.location.search).get("search") || ""
  );

  useEffect(() => {
    function handleSearchCleared() {
      setQuery("");
    }

    window.addEventListener(
      "catalog:search-cleared",
      handleSearchCleared
    );

    return () => {
      window.removeEventListener(
        "catalog:search-cleared",
        handleSearchCleared
      );
    };
  }, []);

  function submitSearch(event) {
    event.preventDefault();

    const search = query.trim();

    window.location.href = search
      ? `/shop?search=${encodeURIComponent(search)}`
      : "/shop";
  }

  return (
    <header className="vinyl-nav">
      <a className="skip-link" href="#content" onClick={skipToContent}>
        Skip to content
      </a>

      <a className="vinyl-mark" href="/" aria-label="VINYL home">
        <span aria-hidden="true" />
        <div className="atelier-brand-copy" aria-hidden="true">
          <strong>Vinyl &amp; Records</strong>
          <small>THE RECORD STORE</small>
        </div>
      </a>

      <button
        ref={menuButton}
        type="button"
        className="mobile-menu"
        onClick={() => setOpen(!open)}
        aria-label="Toggle navigation"
        aria-expanded={open}
      >
        ☰
      </button>

      <nav className={open ? "open" : ""} aria-label="Main navigation">
        <a href="/shop">Shop</a>
        <a href="/shop?sort=newest">New arrivals</a>
        <a href="/genres">Genres</a>
        <a href="/about" onClick={() => setOpen(false)}>About</a>
        <a href="/#newsletter">Newsletter</a>
      </nav>

      <form
        className="nav-search-form"
        role="search"
        onSubmit={submitSearch}
      >
        <label className="sr-only" htmlFor="site-record-search">
          Search records
        </label>

        <div className="nav-search-field">
          <input
            ref={searchInput}
            id="site-record-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search records..."
          />

          {query && (
            <button
              type="button"
              className="nav-search-clear"
              aria-label="Clear search"
              onClick={() => {
                setQuery("");
                searchInput.current?.focus();
              }}
            >
              ×
            </button>
          )}
        </div>

        <button type="submit" aria-label="Submit search">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="10.8" cy="10.8" r="6.5" />
            <path d="m16 16 5 5" />
          </svg>
        </button>
      </form>

      <div className="nav-actions">
        <a href="/profile" aria-label="Your profile">
          <svg viewBox="0 0 24 24">
            <circle cx="12" cy="7" r="3.3" />
            <path d="M5 21v-2c0-4 14-4 14 0v2" />
          </svg>
        </a>

        {canUseCart && (
          <a href="/wishlist" aria-label="Your wishlist">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20.8 5.3a5.3 5.3 0 0 0-7.5 0L12 6.6l-1.3-1.3a5.3 5.3 0 0 0-7.5 7.5L12 21.3l8.8-8.5a5.3 5.3 0 0 0 0-7.5Z" />
            </svg>
          </a>
        )}

        {canUseCart && (
          <a
            href="/cart"
            className="nav-cart-link"
            aria-label={`Shopping cart, ${cartCount} items`}
          >
            <svg viewBox="0 0 24 24">
              <path d="M3 4h2l2.2 11h11.5l2-8H6" />
              <circle cx="9" cy="20" r="1" />
              <circle cx="18" cy="20" r="1" />
            </svg>

            {cartCount > 0 && (
              <span className="cart-count-badge" aria-hidden="true">
                {cartCount > 99 ? "99+" : cartCount}
              </span>
            )}
          </a>
        )}
      </div>
    </header>
  );
}
