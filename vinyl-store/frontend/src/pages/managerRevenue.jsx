
import { useEffect, useState } from "react";
import { getAuthSession } from "../utils/authSession.js";
import { getManagerRevenueReport } from "../services/managerRevenueApi.js";
import RetryButton from "../components/retryButton.jsx";
import "../styles/managerRevenue.css";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS = 731;

const formatMoney = (value) =>
  new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
  }).format(value);

const formatCompact = (value) =>
  "₺" +
  new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);

// Use the store's calendar, not the browser's local timezone.
function storeToday() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const value = (type) =>
    parts.find((part) => part.type === type).value;

  return `${value("year")}-${value("month")}-${value("day")}`;
}

function initialDateRange() {
  const to = storeToday();
  const timestamp = Date.parse(`${to}T00:00:00Z`);
  const from = new Date(timestamp - 29 * DAY_MS)
    .toISOString()
    .slice(0, 10);

  return { from, to };
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const timestamp = Date.parse(`${value}T00:00:00Z`);

  return (
    Number.isFinite(timestamp) &&
    new Date(timestamp).toISOString().slice(0, 10) === value
  );
}

function validateRange(from, to) {
  if (!isValidDate(from) || !isValidDate(to)) {
    return "Choose valid start and end dates.";
  }

  if (from > to) {
    return "The start date must be on or before the end date.";
  }

  const days =
    (Date.parse(`${to}T00:00:00Z`) -
      Date.parse(`${from}T00:00:00Z`)) /
      DAY_MS +
    1;

  if (days > MAX_DAYS) {
    return `The date range cannot exceed ${MAX_DAYS} days.`;
  }

  return "";
}

const chartSeries = [
  { key: "revenue", label: "Revenue", color: "#593047" },
  { key: "cost", label: "Costs", color: "#bd8e8e" },
  { key: "profit", label: "Profit / loss", color: "#6f8a5e" },
];

function RevenueChart({ days }) {
  if (days.length === 0) {
    return <p>No daily figures available for this period.</p>;
  }

  const left = 85;
  const right = 870;
  const top = 25;
  const bottom = 270;

  const amounts = days.flatMap((day) => [
    day.revenue,
    day.cost,
    day.profit,
  ]);

  let minimum = Math.min(0, ...amounts);
  let maximum = Math.max(0, ...amounts);

  // Give a zero-only chart some vertical space.
  if (minimum === maximum) {
    minimum -= 1;
    maximum += 1;
  }

  const x = (index) =>
    days.length === 1
      ? (left + right) / 2
      : left +
        ((right - left) * index) / (days.length - 1);

  const y = (value) =>
    bottom -
    ((value - minimum) / (maximum - minimum)) *
      (bottom - top);

  const linePath = (key) =>
    days
      .map(
        (day, index) =>
          `${index === 0 ? "M" : "L"}${x(index).toFixed(1)} ` +
          `${y(day[key]).toFixed(1)}`
      )
      .join(" ");

  const ticks = Array.from({ length: 5 }, (_, index) =>
    minimum + ((maximum - minimum) * index) / 4
  );

  const labelIndices = [
    ...new Set(
      [0, 0.25, 0.5, 0.75, 1].map((fraction) =>
        Math.round((days.length - 1) * fraction)
      )
    ),
  ];

  return (
    <div className="manager-revenue-chart">
      <div className="manager-revenue-legend">
        {chartSeries.map((series) => (
          <span key={series.key}>
            <i style={{ backgroundColor: series.color }} />
            {series.label}
          </span>
        ))}
      </div>

      <svg
        viewBox="0 0 920 330"
        role="img"
        aria-label="Daily revenue, costs, and profit or loss chart in Turkish lira"
      >
        {ticks.map((tick, index) => (
          <g key={index}>
            <line
              x1={left}
              x2={right}
              y1={y(tick)}
              y2={y(tick)}
              stroke="var(--vinyl-border)"
              strokeWidth="1"
            />
            <text
              x={left - 10}
              y={y(tick) + 4}
              textAnchor="end"
              fontSize="12"
              fill="var(--vinyl-muted)"
            >
              {formatCompact(tick)}
            </text>
          </g>
        ))}

        <line
          x1={left}
          x2={right}
          y1={y(0)}
          y2={y(0)}
          stroke="var(--vinyl-muted)"
          strokeWidth="1.5"
          strokeDasharray="5 4"
        />

        {chartSeries.map((series) => (
          <g key={series.key}>
            <path
              d={linePath(series.key)}
              fill="none"
              stroke={series.color}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {days.length === 1 && (
              <circle
                cx={x(0)}
                cy={y(days[0][series.key])}
                r="5"
                fill={series.color}
              />
            )}
          </g>
        ))}

        {labelIndices.map((index) => (
          <text
            key={index}
            x={x(index)}
            y={bottom + 28}
            fontSize="12"
            textAnchor="middle"
            fill="var(--vinyl-muted)"
          >
            {days[index].date.slice(5)}
          </text>
        ))}
      </svg>
    </div>
  );
}

export default function ManagerRevenue() {
  const [session] = useState(getAuthSession);
  const isSalesManager =
    session?.user?.role === "SALES_MANAGER";

  const [requestedRange, setRequestedRange] =
    useState(initialDateRange);

  const [dates, setDates] = useState(requestedRange);

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(isSalesManager);
  const [error, setError] = useState("");

  const dateError = validateRange(dates.from, dates.to);

  useEffect(() => {
    if (!isSalesManager) return;

    //the first load starts from the initial state, later loads are reset in loadRange
    const controller = new AbortController();

    getManagerRevenueReport(
      session.token,
      requestedRange.from,
      requestedRange.to,
      controller.signal
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          setReport(data);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err.message || "Could not load report.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [isSalesManager, session?.token, requestedRange]);

  //a new range or a retry shows the loading state again before the effect fetches it
  function loadRange(range) {
    setLoading(true);
    setError("");
    setReport(null);
    setRequestedRange(range);
  }

  function submitRange(event) {
    event.preventDefault();

    if (dateError) return;

    loadRange({
      from: dates.from,
      to: dates.to,
    });
  }

  if (!isSalesManager) {
    return (
      <p role="alert">
        Only sales managers can view revenue reports.
      </p>
    );
  }

  const hasActivity =
    report?.days.some(
      (day) => day.revenue !== 0 || day.cost !== 0
    ) ?? false;

  return (
    <section className="manager-revenue">
      <header className="manager-revenue-header">
        <h1>Revenue & Profit Analytics</h1>
        <p>
          Analyze daily revenue, costs, and profit or loss
          over a selected date range.
        </p>
      </header>

      <form
        className="manager-revenue-filters"
        onSubmit={submitRange}
      >
        <label>
          From date
          <input
            type="date"
            value={dates.from}
            onChange={(event) =>
              setDates((current) => ({
                ...current,
                from: event.target.value,
              }))
            }
          />
        </label>

        <label>
          To date
          <input
            type="date"
            value={dates.to}
            onChange={(event) =>
              setDates((current) => ({
                ...current,
                to: event.target.value,
              }))
            }
          />
        </label>

        <button
          type="submit"
          disabled={loading || Boolean(dateError)}
        >
          Generate report
        </button>
      </form>

      {dateError && (
        <p role="alert" className="manager-revenue-error">
          {dateError}
        </p>
      )}

      {loading && (
        <p role="status">Loading revenue report...</p>
      )}

      {error && !loading && (
        <>
          <p role="alert" className="manager-revenue-error">
            Could not load report: {error}
          </p>
          {/* a new object makes the same range load again */}
          <RetryButton onClick={() => loadRange({ ...requestedRange })} />
        </>
      )}

      {report && !loading && (
        <>
          <p className="manager-revenue-period">
            Reporting period: {report.from} to {report.to}
            {" "} (Istanbul time)
          </p>

          <div className="manager-revenue-summary">
            <div>
              <span>Total revenue</span>
              <strong>
                {formatMoney(report.totals.revenue)}
              </strong>
            </div>

            <div>
              <span>Total costs</span>
              <strong>
                {formatMoney(report.totals.cost)}
              </strong>
            </div>

            <div>
              <span>
                {report.totals.profit < 0
                  ? "Net loss"
                  : "Net profit"}
              </span>
              <strong
                className={
                  report.totals.profit < 0
                    ? "manager-revenue-negative"
                    : "manager-revenue-positive"
                }
              >
                {formatMoney(report.totals.profit)}
              </strong>
            </div>
          </div>

          {!hasActivity && (
            <p className="manager-revenue-empty">
              No sales or refunds occurred during this period.
            </p>
          )}

          <div className="manager-revenue-chart-card">
            <h2>Daily Financial Performance</h2>
            <p>
              Revenue, costs, and profit/loss by store date.
              Values below zero represent negative amounts.
            </p>
            <RevenueChart days={report.days} />
          </div>

          <details className="manager-revenue-details">
            <summary>
              View daily figures ({report.days.length} days)
            </summary>

            <div className="manager-revenue-table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Revenue</th>
                    <th scope="col">Costs</th>
                    <th scope="col">Profit / loss</th>
                  </tr>
                </thead>

                <tbody>
                  {report.days.map((day) => (
                    <tr key={day.date}>
                      <td>{day.date}</td>
                      <td>{formatMoney(day.revenue)}</td>
                      <td>{formatMoney(day.cost)}</td>
                      <td
                        className={
                          day.profit < 0
                            ? "manager-revenue-negative"
                            : ""
                        }
                      >
                        {formatMoney(day.profit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
