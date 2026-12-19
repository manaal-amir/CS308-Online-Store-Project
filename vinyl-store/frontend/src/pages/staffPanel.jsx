import { Children, useEffect, useState } from "react";
import NavBar from "../components/layout/navBar.jsx";
import Footer from "../components/layout/footer.jsx";
import AgentChat from "../components/layout/agentChat.jsx";
import { getAuthSession, subscribeToAuthSession } from "../utils/authSession.js";
import "../styles/orders.css";
import "../styles/staffPanel.css";

const overviewTab = { href: "/manager", label: "Overview" };
const invoicesTab = { href: "/manager/invoices", label: "Invoices" };

const pricesTab = { href: "/manager/prices", label: "Prices" };
const returnsTab = { href: "/manager/returns", label: "Returns" };
const supportTab = { href: "/manager/support", label: "Support chats" };
const discountsTab = { href: "/manager/discounts", label: "Discounts" };
const revenueTab = { href: "/manager/revenue", label: "Revenue & Profit" };

const staffRoles = {
  PRODUCT_MANAGER: {
    title: "Product management",
    tabs: [
      { href: "/manager/deliveries", label: "Deliveries" },
      { href: "/manager/catalogue", label: "Catalogue" },
      { href: "/manager/comments", label: "Comments" },
      invoicesTab,
      { href: "/manager/genres", label: "Genres" },
    ],
  },

  SALES_MANAGER: {
    title: "Sales management",
    tabs: [
      overviewTab,
      pricesTab,
      discountsTab,
      revenueTab,
      invoicesTab,
      returnsTab,
    ],
  },

  SUPPORT_AGENT: {
    title: "Customer support",
    tabs: [supportTab],
  },
};

export function getStaffLandingPath(role) {
  return Object.hasOwn(staffRoles, role) ? staffRoles[role].tabs[0]?.href : undefined;
}

export default function StaffPanel({ path, children }) {
  const [session, setSession] = useState(getAuthSession);
  useEffect(() => subscribeToAuthSession(() => setSession(getAuthSession())), []);
  const panel = Object.hasOwn(staffRoles, session?.user?.role)
    ? staffRoles[session.user.role]
    : null;
  const currentTab = panel?.tabs.find((tab) => tab.href === path);

  return (
    <div className="vinyl-site orders-site">
      <NavBar />
      <main className="orders-page orders-page-wide">
        {!session && (
          <p className="orders-state">
            <a href={`/sign-in?${new URLSearchParams({ returnTo: path })}`}>Sign in</a> to open the staff panel.
          </p>
        )}
        {session && !panel && (
          <p className="orders-state" role="alert">This panel is available to staff only.</p>
        )}
        {panel && (
          <>
            <header className="staff-panel-header">
              {path === "/manager" ? <h1>{panel.title}</h1> : <p>{panel.title}</p>}
              {panel.tabs.length > 0 && (
                <nav aria-label="Staff menu" className="staff-panel-tabs">
                  {panel.tabs.map(({ href, label }) => (
                    <a key={href} href={href} aria-current={path === href ? "page" : undefined}
                      onClick={currentTab === supportTab ? (event) => event.preventDefault() : undefined}>
                      {label}
                    </a>
                  ))}
                </nav>
              )}
            </header>
            {currentTab === overviewTab &&
              Children.toArray(children).length === 0 && (
                <p className="orders-state">
                  Choose a tab to manage the store.
                </p>
              )}
            {currentTab === supportTab && (
              <AgentChat key={session.token} token={session.token} agentId={session.user.id} />
            )}
            {currentTab && <div className="staff-page">{children}</div>}
            {!currentTab && path !== "/manager" && (
              <p className="orders-state" role="alert">This page is unavailable for your account.</p>
            )}
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
