
import { useEffect, useState } from "react";
import { getAuthSession } from "../utils/authSession.js";
import { getSalesDashboardSummary } from "../services/managerDashboardApi.js";
import "../styles/managerDashboard.css";

const DAY_MS = 24 * 60 * 60 * 1000;

const tools = [
  {
    title: "Product prices",
    href: "/manager/prices",
    description: "Review and update record prices.",
  },
  {
    title: "Discounts",
    href: "/manager/discounts",
    description: "Select records and apply promotions.",
  },
  {
    title: "Revenue & profit",
    href: "/manager/revenue",
    description: "Analyze daily sales and profitability.",
  },
  {
    title: "Invoices",
    href: "/manager/invoices",
    description: "View customer invoices and orders.",
  },
  {
    title: "Returns",
    href: "/manager/returns",
    description: "Review and process return requests.",
  },
];

const formatMoney = (value) =>
  new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
  }).format(value);

function storeToday() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const get = (type) =>
    parts.find((part) => part.type === type).value;

  return `${get("year")}-${get("month")}-${get("day")}`;
}

function recentStoreWeek() {
  const to = storeToday();
  const timestamp = Date.parse(`${to}T00:00:00Z`);

  const from = new Date(timestamp - 6 * DAY_MS)
    .toISOString()
    .slice(0, 10);

  return { from, to };
}

export default function ManagerDashboard({
  availablePaths = [],
}) {
  const [session] = useState(getAuthSession);
  const isSalesManager =
    session?.user?.role === "SALES_MANAGER";

  const [range] = useState(recentStoreWeek);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(isSalesManager);
  const [error, setError] = useState("");
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    if (!isSalesManager) return;

    //the first load starts from these values, a retry resets them where it is clicked
    const controller = new AbortController();

    getSalesDashboardSummary(
      session.token,
      range.from,
      range.to,
      controller.signal
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          setReport(data);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err.message || "Could not load dashboard.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [
    isSalesManager,
    session?.token,
    range,
    retryCount,
  ]);

  if (!isSalesManager) {
    return (
      <p role="alert">
        Only sales managers can access this dashboard.
      </p>
    );
  }

  return (
    <section className="manager-dashboard">
      <header className="manager-dashboard-hero">
        <span className="manager-dashboard-eyebrow">
          SALES MANAGEMENT
        </span>

        <h2>Store Overview</h2>

        <p>
          Monitor recent financial performance and access
          your sales management tools in one place.
        </p>

        <span className="manager-dashboard-period">
          Last 7 days: {range.from} to {range.to}
          {" · "}Istanbul time
        </span>
      </header>

      <div className="manager-dashboard-section-heading">
        <div>
          <h3>Financial performance</h3>
          <p>
            Revenue, costs and net profit from the
            store's reporting system.
          </p>
        </div>
      </div>

      {loading && (
        <p role="status">Loading sales overview...</p>
      )}

      {error && !loading && (
        <div className="manager-dashboard-error" role="alert">
          <p>Could not load sales overview: {error}</p>

          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setError("");
              setRetryCount((count) => count + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}

      {report && !loading && !error && (
        <div className="manager-dashboard-metrics">
          <article>
            <span>Revenue (last 7 days)</span>
            <strong>
              {formatMoney(report.totals.revenue)}
            </strong>
            <small>Net sales after refunds</small>
          </article>

          <article>
            <span>Costs (last 7 days)</span>
            <strong>
              {formatMoney(report.totals.cost)}
            </strong>
            <small>Recorded cost of goods sold</small>
          </article>

          <article>
            <span>
              {report.totals.profit < 0
                ? "Net loss"
                : "Net profit"}
            </span>

            <strong
              className={
                report.totals.profit < 0
                  ? "manager-dashboard-loss"
                  : "manager-dashboard-profit"
              }
            >
              {formatMoney(report.totals.profit)}
            </strong>

            <small>Revenue minus costs</small>
          </article>
        </div>
      )}

      <div className="manager-dashboard-section-heading">
        <div>
          <h3>Management tools</h3>
          <p>
            Quickly navigate to the tools you need.
          </p>
        </div>
      </div>

      <div className="manager-dashboard-tools">
        {tools.map((tool) => {
          const available = availablePaths.includes(tool.href);

          const content = (
            <>
              <strong>{tool.title}</strong>
              <p>{tool.description}</p>
              <span>
                {available
                  ? "Open tool →"
                  : "Available after feature merge"}
              </span>
            </>
          );

          return available ? (
            <a
              key={tool.href}
              href={tool.href}
              className="manager-dashboard-tool"
            >
              {content}
            </a>
          ) : (
            <div
              key={tool.href}
              className="manager-dashboard-tool manager-dashboard-tool-pending"
              aria-disabled="true"
            >
              {content}
            </div>
          );
        })}
      </div>
    </section>
  );
}
