
import CoverImage from "../components/records/coverImage.jsx";
import { useEffect, useState } from "react";
import {
  loginUser,
  registerUser,
  API_BASE_URL,
  getProducts,
} from "../services/api.js";
import {
  getGuestCart,
  mergeGuestCartAfterLogin,
} from "../utils/guestCart.js";
import {
  clearAuthSession,
  getAuthSession,
  saveAuthSession,
} from "../utils/authSession.js";
import {
  getWishlist,
  removeFromWishlist,
} from "../services/wishlistApi.js";
import { formatPrice } from "../utils/productFormat.js";
import { getOrders } from "../services/ordersApi.js";
import { formatOrderDate } from "../utils/orderStatus.js";
import { StatusBadge } from "./orders.jsx";
import RetryButton from "../components/retryButton.jsx";
import NavBar from "../components/layout/navBar.jsx";
import Footer from "../components/layout/footer.jsx";
import heroImage from "../assets/hero/hero.png";
import "../styles/home.css";
import "../styles/account.css";
import { getUserProfile } from "../services/userProfileApi.js";
import { getSafeReturnTo, returnToNotice, signInPath, withReturnTo } from "../utils/returnTo.js";
import { passwordProblem, signUpProblem } from "../utils/signUpValidation.js";

// "/sign-in/" and "/sign-in" are the same page.
function currentPath() {
  const path = window.location.pathname.replace(/(.)\/+$/, "$1");
  return path === "/account-settings" ? "/profile" : path;
}

const profileSections = [
  { href: "/profile", label: "Profile overview", icon: "◉" },
  { href: "/orders", label: "My Orders", icon: "▤", customerOnly: true },
  { href: "/wishlist", label: "Wishlist", icon: "♡", customerOnly: true },
];


function toAccountRecord(item) {
  const title = item.name || item.model || "Untitled record";

  const artist =
    typeof item.artist === "object"
      ? item.artist?.name || ""
      : item.artist || "";

  return {
    id: item.productId ?? item.id,
    title,
    artist,
    price: Number(item.price ?? 0),
    imageUrl: item.imageUrl || null,
    addedAt: item.addedAt,
    cover: "blue",
    initials: title
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word.charAt(0).toUpperCase())
      .join(""),
  };
}


// The message shown when the sign-in or sign-up page opens: an expired session, or the reason the
// visitor was sent here (for example "Please sign in to complete your purchase.").
function initialAuthNotice(path) {
  const search = window.location.search;
  if (path === "/sign-in" && new URLSearchParams(search).get("expired") === "1") {
    return "Your session has expired. Please sign in again.";
  }
  if (path === "/sign-in" || path === "/create-account") {
    return returnToNotice(getSafeReturnTo(search), path === "/create-account" ? "create-account" : "sign-in");
  }
  return "";
}

export default function Account() {
  const [path, setPath] = useState(currentPath);
  const [session, setSession] = useState(getAuthSession);
  const [wishlist, setWishlist] = useState([]);
  const [wishlistLoading, setWishlistLoading] = useState(false);
  const [wishlistError, setWishlistError] = useState("");
  const [wishlistLoadAttempt, setWishlistLoadAttempt] = useState(0);
  const [removingWishlistId, setRemovingWishlistId] = useState(null);
  const [notice, setNotice] = useState(() => initialAuthNotice(path));
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    function handleNavigation() {
      // Keep old bookmarks working without rendering the removed Settings page.
      if (window.location.pathname.replace(/(.)\/+$/, "$1") === "/account-settings") {
        window.history.replaceState(window.history.state, "", "/profile");
      }
      setPath(currentPath());
    }

    handleNavigation();
    window.addEventListener("popstate", handleNavigation);

    return () => {
      window.removeEventListener("popstate", handleNavigation);
    };
  }, []);


  const isWishlistCustomer =
    session?.user?.role === "CUSTOMER" &&
    session?.user?.id != null &&
    Boolean(session?.token);
  const showsWishlist =
    (path === "/wishlist" || path === "/profile") && isWishlistCustomer;

  //when the page, the account or a retry changes, the wishlist state is reset while rendering,
  //as react suggests, so the effect below only has to load it
  const wishlistKey = showsWishlist
    ? `${path}:${session.token}:${session.user.id}:${wishlistLoadAttempt}`
    : "none";
  const [wishlistShownFor, setWishlistShownFor] = useState(null);
  if (wishlistShownFor !== wishlistKey) {
    setWishlistShownFor(wishlistKey);
    if (showsWishlist) {
      setWishlistLoading(true);
    } else {
      setWishlist([]);
      setWishlistLoading(false);
    }
    setWishlistError("");
  }

  useEffect(() => {
    if (!showsWishlist) return;
    const controller = new AbortController();

    getWishlist(session.token, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) {
          setWishlist(items.map(toAccountRecord));
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted && error.name !== "AbortError") {
          setWishlist([]);
          setWishlistError(error.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setWishlistLoading(false);
        }
      });

    return () => controller.abort();
  }, [showsWishlist, path, session?.token, session?.user?.id, wishlistLoadAttempt]);

  async function handleRemoveWishlist(productId) {
    if (!session?.token || session?.user?.id == null) {
      setWishlistError("Please sign in to manage your wishlist.");
      return;
    }

    if (removingWishlistId !== null) {
      return;
    }

    setRemovingWishlistId(String(productId));
    setWishlistError("");

    try {
      await removeFromWishlist(session.token, productId);

      setWishlist((current) =>
        current.filter(
          (record) => String(record.id) !== String(productId)
        )
      );
    } catch (error) {
      setWishlistError(error.message);
    } finally {
      setRemovingWishlistId(null);
    }
  }


  async function handleRegister(event) {
    event.preventDefault();
    // A double click would otherwise send two sign-ups, and the second one's
    // "email already registered" error would replace the success message.
    if (isSubmitting) return;
    setNotice("");

    const form = event.currentTarget;
    const formData = new FormData(form);

    const password = String(formData.get("password") || "");
    const confirmPassword = String(
      formData.get("confirm-password") || ""
    );

    if (password !== confirmPassword) {
      setNotice("Passwords do not match.");
      return;
    }

    //same rules as the backend: length, no space at the start or end, a letter and a number
    const passwordError = passwordProblem(password);
    if (passwordError) {
      setNotice(passwordError);
      return;
    }

    const userData = {
      name: String(formData.get("name") || "").trim(),
      lastname: String(formData.get("lastname") || "").trim(),
      taxId: String(formData.get("taxId") || "").trim(),
      homeAddress: String(
        formData.get("homeAddress") || ""
      ).trim(),
      email: String(formData.get("email") || "").trim(),
      password,
    };

    //required fields, letters only names, a 10 or 11 digit tax id and a real address
    const fieldError = signUpProblem(userData);
    if (fieldError) {
      setNotice(fieldError);
      return;
    }

    setIsSubmitting(true);
    try {
      await registerUser(userData);
      setNotice(
        "Account created successfully! You can now sign in."
      );
      form.reset();
      // Keep the return address, so signing in next goes straight back to checkout.
      window.history.replaceState({}, "", withReturnTo("/sign-in"));
      setPath("/sign-in");
    } catch (error) {
      setNotice(
        error.message ||
        "Registration failed. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleLogin(event) {
    event.preventDefault();
    setNotice("");
    setIsSubmitting(true);

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") || "").trim();
    const password = String(formData.get("password") || "");
    const remember = formData.get("remember") === "on";

    try {
      const authenticated = await loginUser({
        email,
        password,
      });

      saveAuthSession(authenticated, remember);
      setSession(authenticated);

      //merge the guest cart first, so checkout sees the merged items
      if (authenticated.user?.role === "CUSTOMER" && getGuestCart().length > 0) {
        try {
          const result = await mergeGuestCartAfterLogin(
            authenticated.token,
            API_BASE_URL
          );

          if (result?.adjustments?.length) {
            setNotice(
              "You're signed in. Some cart quantities were adjusted to match stock."
            );
          }
        } catch (error) {
          setNotice(
            `You're signed in, but cart sync failed: ${error.message}`
          );
        }
      }

      if (getAuthSession()?.token !== authenticated.token) {
        setSession(null);
        setNotice("Your session has expired. Please sign in again.");
        return;
      }

      // Resume the page the user was visiting before signing in.
      const returnTo = getSafeReturnTo();
      if (returnTo) {
        window.location.assign(returnTo);
        return;
      }

      window.history.pushState({}, "", "/profile");
      setPath("/profile");
    } catch (error) {
      setNotice(
        error.message ||
        "Sign in failed. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleLogout(event) {
    event.preventDefault();

    if (session?.token) {
      fetch(`${API_BASE_URL}/api/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session.token}` },
        keepalive: true,
      }).catch(() => {
        // Local sign-out still works if the server is unreachable.
      });
    }
    clearAuthSession();
    setSession(null);
    setWishlist([]);
    setWishlistError("");
    setNotice("You have been signed out.");

    window.history.pushState({}, "", "/sign-in");
    setPath("/sign-in");
  }

  function pageContent() {
    if (path === "/sign-in") {
      return (
        <AuthPage
          mode="sign-in"
          notice={notice}
          isSubmitting={isSubmitting}
          onSubmit={handleLogin}
          onNotice={setNotice}
        />
      );
    }

    if (path === "/create-account") {
      return (
        <AuthPage
          mode="create-account"
          notice={notice}
          isSubmitting={isSubmitting}
          onSubmit={handleRegister}
          onNotice={setNotice}
        />
      );
    }

    if (!session?.token) {
      return (
        <div className="account-sign-in-prompt">
          <header className="account-heading">
            <h1>Please sign in</h1>
            <p>Sign in to access your profile, wishlist, and orders.</p>
            <a
              className="account-primary-button"
              href={signInPath(path)}
            >
              Sign in
            </a>
          </header>
        </div>
      );
    }

    if (path === "/wishlist" && session.user.role === "CUSTOMER") {
      return (
        <AccountShell
          activePath={path}
          user={session.user}
          onLogout={handleLogout}
        >
          <WishlistPage
            records={wishlist}
            loading={wishlistLoading}
            error={wishlistError}
            onRetry={() => setWishlistLoadAttempt((attempt) => attempt + 1)}
            onRemove={handleRemoveWishlist}
            removingId={removingWishlistId}
          />
        </AccountShell>
      );
    }

    return (
      <AccountShell
        activePath="/profile"
        user={session.user}
        onLogout={handleLogout}
      >
        <OverviewPage
          token={session.token}
          user={session.user}
          notice={notice}
          wishlistCount={wishlist.length}
          wishlistLoading={wishlistLoading}
          wishlistError={wishlistError}
        />
      </AccountShell>
    );
  }

  return (
    <div className="vinyl-site account-site atelier-storefront">
      <NavBar />
      <main>{pageContent()}</main>
      <Footer />
    </div>
  );
}

function AuthPage({
  mode,
  notice,
  onSubmit,
  onNotice,
  isSubmitting = false,
}) {
  const isSignIn = mode === "sign-in";

  function handleSubmit(event) {
    if (!isSignIn) {
      const password =
        event.currentTarget.elements.namedItem(
          "password"
        ).value;

      const confirmation =
        event.currentTarget.elements.namedItem(
          "confirm-password"
        ).value;

      if (password !== confirmation) {
        event.preventDefault();
        onNotice("Passwords do not match.");
        return;
      }
    }

    onSubmit(event);
  }

  return (
    <div
      className={`auth-page${isSignIn ? " is-sign-in" : " is-create-account"
        }`}
    >
      <p className="account-breadcrumb">
        <a href="/">Home</a>
        <span>/</span>
        {isSignIn ? "Sign in" : "Create account"}
      </p>

      <div className="auth-layout">
        <section
          className="auth-story"
          style={{
            "--auth-image": `url("${heroImage}")`,
          }}
        >
          <a className="auth-story-mark" href="/">
            VINYL
          </a>

          <div>
            <h1>
              Where Sound
              <br />
              Has Soul.
            </h1>
            <p>
              The records you love. The ones you've yet
              to find.
              <br />
              A listening life, beautifully collected.
            </p>
          </div>
        </section>

        <section className="auth-form-panel">
          <span className="account-eyebrow">
            {isSignIn
              ? "WELCOME BACK"
              : "JOIN THE COMMUNITY"}
          </span>

          <h1>
            {isSignIn
              ? "Welcome back."
              : "Create account."}
          </h1>

          <p className="auth-intro">
            {isSignIn
              ? "Sign in to your account to continue."
              : "Make room for good music. Create your account to get started."}
          </p>

          <form onSubmit={handleSubmit}>
            {!isSignIn && (
              <>
                <label htmlFor="account-name">
                  First name
                </label>
                <input
                  id="account-name"
                  name="name"
                  autoComplete="given-name"
                  placeholder="Your first name"
                  maxLength={100}
                  required
                />

                <label htmlFor="account-lastname">
                  Last name
                </label>
                <input
                  id="account-lastname"
                  name="lastname"
                  autoComplete="family-name"
                  placeholder="Your last name"
                  maxLength={100}
                  required
                />

                <label htmlFor="account-tax-id">
                  Tax ID
                </label>
                <input
                  id="account-tax-id"
                  name="taxId"
                  type="text"
                  inputMode="numeric"
                  placeholder="10 or 11 digits"
                  maxLength={11}
                  required
                />

                <label htmlFor="account-address">
                  Home address
                </label>
                <input
                  id="account-address"
                  name="homeAddress"
                  autoComplete="street-address"
                  placeholder="Your home address"
                  maxLength={300}
                  required
                />
              </>
            )}

            <label htmlFor="account-email">
              Email address
            </label>
            <input
              id="account-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="Your email address"
              maxLength={254}
              required
            />

            <label htmlFor="account-password">
              Password
            </label>
            <input
              id="account-password"
              name="password"
              type="password"
              autoComplete={
                isSignIn
                  ? "current-password"
                  : "new-password"
              }
              placeholder={
                isSignIn
                  ? "Your password"
                  : "Create a password"
              }
              // Only new passwords need 8 characters; the login API has no minimum.
              minLength={isSignIn ? undefined : 8}
              required
            />

            {!isSignIn && (
              <>
                <label htmlFor="account-confirm-password">
                  Confirm password
                </label>
                <input
                  id="account-confirm-password"
                  name="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  minLength="8"
                  required
                />
              </>
            )}

            {isSignIn && (
              <div className="auth-form-options">
                <label className="auth-checkbox">
                  <input
                    type="checkbox"
                    name="remember"
                  />
                  Remember me
                </label>
              </div>
            )}

            <button
              className="account-primary-button"
              type="submit"
              disabled={isSubmitting}
            >
              {isSubmitting
                ? isSignIn ? "Signing in…" : "Creating account…"
                : isSignIn
                  ? "Log in"
                  : "Create Account"}
            </button>

            {notice && (
              <p
                className="account-notice"
                role="status"
              >
                {notice}
              </p>
            )}
          </form>

          <p className="auth-switch">
            {isSignIn
              ? "New to VINYL?"
              : "Already have an account?"}{" "}
            <a
              href={
                isSignIn
                  ? withReturnTo("/create-account")
                  : withReturnTo("/sign-in")
              }
            >
              {isSignIn
                ? "Create an account"
                : "Sign in"}
            </a>
          </p>
        </section>
      </div>
    </div>
  );
}

function AccountShell({
  activePath,
  children,
  user,
  onLogout,
}) {
  const isStaff = ["PRODUCT_MANAGER", "SALES_MANAGER", "SUPPORT_AGENT"].includes(user?.role);
  const availableSections = profileSections.filter(({ customerOnly }) =>
    !customerOnly || user?.role === "CUSTOMER");
  const sections = isStaff
    ? [...availableSections, { href: "/manager", label: "Staff panel", icon: "▦" }]
    : availableSections;

  const accountLabel =
    user?.email?.split("@")[0] || "Your account";

  const initials =
    accountLabel
      .split(/[.\s_-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) =>
        part.charAt(0).toUpperCase()
      )
      .join("") || "A";

  return (
    <div className="account-page">
      <p className="account-breadcrumb">
        <a href="/">Home</a>
        <span>/</span>
        <a href="/profile">My Account</a>
        <span>/</span>
        {sections.find(
          (section) => section.href === activePath
        )?.label || "Profile overview"}
      </p>

      <div className="account-layout">
        <aside className="account-sidebar">
          <div className="account-avatar">
            {initials}
          </div>
          <h2>{accountLabel}</h2>
          {user?.email && <p>{user.email}</p>}

          <nav aria-label="Account navigation">
            {sections.map((section) => (
              <a
                href={section.href}
                className={
                  section.href === activePath
                    ? "is-active"
                    : ""
                }
                key={section.href}
                aria-current={
                  section.href === activePath
                    ? "page"
                    : undefined
                }
              >
                <span aria-hidden="true">
                  {section.icon}
                </span>
                {section.label}
              </a>
            ))}

            <a
              href="/sign-in"
              onClick={onLogout}
            >
              <span aria-hidden="true">↪</span>
              Log Out
            </a>
          </nav>

          {!isStaff && (
            <div className="sidebar-help">
              <h3>Need a hand?</h3>
              <p>
                We're here to help with your orders
                and account.
              </p>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event("support-chat:open"))}
              >
                Contact our team →
              </button>
            </div>
          )}
        </aside>

        <section className="account-content">
          {children}
        </section>
      </div>
    </div>
  );
}

// Loads the signed-in customer's orders (newest first) for the overview.
// Only customer accounts have an order history.
function useOrderSummary(token, role) {
  const hasHistory = role === "CUSTOMER" && Boolean(token);
  const [summary, setSummary] = useState({
    status: hasHistory ? "loading" : "unavailable",
    orders: [],
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!hasHistory) return undefined;

    const controller = new AbortController();
    getOrders(token, controller.signal)
      .then((orders) =>
        setSummary({ status: "ready", orders: Array.isArray(orders) ? orders : [] }),
      )
      .catch((error) => {
        if (error.name === "AbortError") return;
        setSummary({ status: "error", orders: [] });
      });

    return () => controller.abort();
  }, [token, hasHistory, attempt]);

  function retry() {
    setSummary({ status: "loading", orders: [] });
    setAttempt((current) => current + 1);
  }

  return { ...summary, retry };
}

export function LatestOrderPanel({ summary }) {
  const latest = summary.orders[0];

  return (
    <section className="account-panel latest-order" id="orders">
      <div className="account-panel-heading">
        <div>
          <span className="account-eyebrow">YOUR LATEST ORDER</span>
          <h2>{latest ? `Order #${latest.id}` : "Order history"}</h2>
        </div>
        <a href="/orders">View all orders →</a>
      </div>

      {summary.status === "loading" && <p role="status">Loading your orders…</p>}
      {summary.status === "error" && (
        <>
          <p role="alert">We could not load your orders right now.</p>
          <RetryButton onClick={summary.retry} />
        </>
      )}
      {summary.status === "unavailable" && (
        <p>Order history is only available for customer accounts.</p>
      )}
      {summary.status === "ready" && !latest && (
        <p>
          You have not placed any orders yet. <a href="/shop">Browse records →</a>
        </p>
      )}
      {latest && (
        <>
          <p className="order-date">
            Placed on {formatOrderDate(latest.createdAt)}{" "}
            <StatusBadge status={latest.status} />
          </p>
          <p>
            Total {formatPrice(latest.total)} ·{" "}
            <a href={`/orders/${latest.id}`}>View details →</a>
          </p>
        </>
      )}
    </section>
  );
}

function useAccountProfile(token) {
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState("");
  const [attempt, setAttempt] = useState(0);

  //another account or a retry starts from an empty, loading profile, reset while rendering
  const profileKey = `${token}:${attempt}`;
  const [profileFor, setProfileFor] = useState(profileKey);
  if (profileFor !== profileKey) {
    setProfileFor(profileKey);
    setProfile(null);
    setProfileError("");
    setProfileLoading(true);
  }

  useEffect(() => {
    const controller = new AbortController();

    getUserProfile(token, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setProfile(data);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted && error.name !== "AbortError") {
          setProfileError(error.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setProfileLoading(false);
        }
      });

    return () => controller.abort();
  }, [token, attempt]);

  const retryProfile = () => setAttempt((current) => current + 1);

  return { profile, profileLoading, profileError, retryProfile };
}

function OverviewPage({
  token,
  user,
  notice,
  wishlistCount,
  wishlistLoading,
  wishlistError,
}) {
  const orderSummary = useOrderSummary(token, user?.role);
  const { profile, profileLoading, profileError, retryProfile } = useAccountProfile(token);
  const isCustomer = user?.role === "CUSTOMER";
  const fullName = [profile?.name, profile?.lastname].filter(Boolean).join(" ").trim();
  const memberYear = profile?.createdAt ? new Date(profile.createdAt).getFullYear() : NaN;
  return (
    <>
      <header className="account-heading">
        <span className="account-eyebrow">
          MY ACCOUNT
        </span>
        <h1>Profile overview</h1>
        {fullName && <p>Welcome, {fullName}</p>}
      </header>

      {notice && (
        <p
          className="account-notice"
          role="status"
        >
          {notice}
        </p>
      )}

      {isCustomer && wishlistError && (
        <p
          className="account-notice"
          role="alert"
        >
          {wishlistError}
        </p>
      )}

      <div className="account-stat-grid">
        {isCustomer && (
          <>
            <StatCard
              label="Total orders"
              value={orderSummary.status === "ready" ? orderSummary.orders.length : "—"}
              detail={
                orderSummary.status === "loading"
                  ? "Loading orders…"
                  : orderSummary.status === "ready"
                    ? "Orders you have placed"
                    : "Order history not available"
              }
            />
            <StatCard
              label="Wishlist"
              value={wishlistLoading || wishlistError ? "—" : wishlistCount}
              detail="Records saved for later"
            />
          </>
        )}
        <StatCard
          label="Member since"
          value={Number.isFinite(memberYear) ? memberYear : "—"}
          detail="Your account"
        />
      </div>

      <div className="overview-columns">
        {isCustomer && <LatestOrderPanel summary={orderSummary} />}

        <section className="account-panel account-details">
          <div className="account-panel-heading">
            <div>
              <span className="account-eyebrow">
                YOUR DETAILS
              </span>
              <h2>Account information</h2>
            </div>
          </div>


          <dl>
            {profileLoading && (
              <div>
                <dt>Status</dt>
                <dd role="status">Loading your profile...</dd>
              </div>
            )}

            {profileError && (
              <div>
                <dt>Status</dt>
                <dd role="alert">
                  Could not load your profile: {profileError}
                </dd>
                <dd>
                  <RetryButton onClick={retryProfile} />
                </dd>
              </div>
            )}

            {profile && (
              <>
                <div>
                  <dt>First name</dt>
                  <dd>{profile.name || "—"}</dd>
                </div>
                <div>
                  <dt>Last name</dt>
                  <dd>{profile.lastname || "—"}</dd>
                </div>
                {isCustomer && (
                  <>
                    <div>
                      <dt>Customer ID</dt>
                      <dd>{profile.id}</dd>
                    </div>
                    <div>
                      <dt>Tax ID</dt>
                      <dd>{profile.taxId || "Not provided"}</dd>
                    </div>
                  </>
                )}
                <div>
                  <dt>Email</dt>
                  <dd>{profile.email}</dd>
                </div>
                <div>
                  <dt>Home address</dt>
                  <dd>{profile.homeAddress?.trim() || "No address saved"}</dd>
                </div>
              </>
            )}
          </dl>
        </section>
      </div>

      {isCustomer && <AccountRecommendations />}
    </>
  );
}

function AccountRecommendations() {
  const [records, setRecords] = useState([]);

  useEffect(() => {
    const controller = new AbortController();

    getProducts(controller.signal, "popularity")
      .then((products) => {
        if (!controller.signal.aborted) {
          setRecords(products
            .filter((product) => Number(product.quantity) > 0 && product.imageUrl)
            .slice(0, 3)
            .map(toAccountRecord));
        }
      })
      .catch(() => {
        // The rest of the profile is still available if recommendations cannot load.
      });

    return () => controller.abort();
  }, []);

  if (records.length === 0) return null;

  return (
    <section className="account-recommendations">
      <div className="account-panel-heading">
        <h2>You might also love</h2>
        <a href="/shop">Explore all records →</a>
      </div>

      <div className="account-mini-grid">
        {records.map((record) => <MiniRecord key={record.id} record={record} />)}
      </div>
    </section>
  );
}

function StatCard({ label, value, detail }) {
  return (
    <article className="account-stat-card">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}

function WishlistPage({
  records,
  onRemove,
  onRetry,
  loading,
  error,
  removingId,
}) {
  const [sort, setSort] = useState("recent");

  const sortedRecords = [...records].sort(
    (first, second) => {
      if (sort === "artist") {
        return first.artist.localeCompare(
          second.artist
        );
      }


      if (sort === "price") {
        return first.price - second.price;
      }

      if (sort === "recent") {
        const firstDate = Date.parse(first.addedAt || "") || 0;
        const secondDate = Date.parse(second.addedAt || "") || 0;

        return secondDate - firstDate;
      }

      return 0;
    }
  );

  return (
    <>
      <header className="account-heading wishlist-heading">
        <div>
          <span className="account-eyebrow">
            SAVED FOR A GOOD DAY
          </span>
          <h1>Your Wishlist</h1>
          <p>
            The records you love, waiting
            for their moment.
          </p>
        </div>

        <label className="wishlist-sort">
          Sort by
          <select
            value={sort}
            onChange={(event) =>
              setSort(event.target.value)
            }
          >
            <option value="recent">
              Recently saved
            </option>
            <option value="artist">
              Artist
            </option>
            <option value="price">
              Price
            </option>
          </select>
        </label>
      </header>

      {error && (
        <div className="account-notice">
          <p role="alert">Wishlist request failed: {error}</p>
          {records.length === 0 && (
            <button type="button" className="account-secondary-button" onClick={onRetry}>
              Retry wishlist
            </button>
          )}
        </div>
      )}

      {loading ? (
        <p>Loading your wishlist...</p>
      ) : error && records.length === 0 ? null : records.length ? (
        <div className="wishlist-grid">
          {sortedRecords.map((record) => (
            <WishlistCard
              removing={removingId === String(record.id)}
              key={record.id}
              record={record}
              onRemove={() =>
                onRemove(record.id)
              }
            />
          ))}
        </div>
      ) : (
        <div className="empty-wishlist">
          <span aria-hidden="true">
            ♡
          </span>
          <h2>
            Your wishlist is waiting.
          </h2>
          <p>
            Save a few records and they'll
            find a home here.
          </p>
          <a
            className="account-primary-button"
            href="/shop"
          >
            Browse records
          </a>
        </div>
      )}

      {!loading && !error && (
        <p className="wishlist-footnote">
          ♡ Select the heart on a record to save it to your wishlist.
        </p>
      )}
    </>
  );
}

function WishlistCard({ record, onRemove, removing = false }) {
  const productUrl = `/product/${record.id}`;

  return (
    <article className="wishlist-card">
      <div className="wishlist-artwork">
        <a href={productUrl} aria-label={`View ${record.title}`}>
          <CoverImage
            className="wishlist-cover-image"
            src={record.imageUrl}
            alt={`${record.title} cover`}
            loading="lazy"
          >
            <RecordArtwork record={record} />
          </CoverImage>
        </a>

        <button
          type="button"
          className="save-record is-saved"
          disabled={removing}
          onClick={onRemove}
          aria-label={`Remove ${record.title} from wishlist`}
        >
          {removing ? "…" : "♥"}
        </button>
      </div>

      <div className="wishlist-record-info">
        {record.artist && <p>{record.artist}</p>}
        <h2><a href={productUrl}>{record.title}</a></h2>
        <strong>
          {formatPrice(record.price)}
        </strong>
      </div>

      <a
        className="account-primary-button wishlist-add"
        href={productUrl}
      >
        View Product
      </a>
    </article>
  );
}

function MiniRecord({ record }) {
  return (
    <article className="mini-record">
      <a
        href={`/product/${record.id}`}
        className="mini-record-art"
      >
        <CoverImage
          className="mini-record-cover"
          src={record.imageUrl}
          alt={`${record.title} cover`}
          loading="lazy"
        >
          <RecordArtwork record={record} />
        </CoverImage>
      </a>
      <h3>{record.artist}</h3>
      <p>{record.title}</p>
      <strong>
        {formatPrice(record.price)}
      </strong>
    </article>
  );
}

function RecordArtwork({ record }) {
  return (
    <span
      className={`record-artwork art-${record.cover}`}
      aria-label={`${record.title} cover placeholder`}
    >
      <span
        className="record-art-disc"
        aria-hidden="true"
      />
      <span
        className="record-art-label"
        aria-hidden="true"
      >
        {record.initials}
      </span>

      {record.cover === "prism" && (
        <span
          className="record-prism"
          aria-hidden="true"
        />
      )}

      {record.cover === "street" && (
        <span
          className="record-crosswalk"
          aria-hidden="true"
        />
      )}

      <span className="record-art-title">
        {record.title}
      </span>
    </span>
  );
}
