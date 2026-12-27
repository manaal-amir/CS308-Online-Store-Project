// Product manager delivery list (SCRUM-132): products to be delivered and where to.
import { useEffect, useState } from "react";
import RetryButton from "../components/retryButton.jsx";
import NavBar from "../components/layout/navBar.jsx";
import Footer from "../components/layout/footer.jsx";
import { StatusBadge } from "./orders.jsx";
import { getDeliveries } from "../services/deliveriesApi.js";
import { updateOrderStatus } from "../services/ordersApi.js";
import { nextStatus, statusLabel } from "../utils/orderStatus.js";
import { expireAuthSession, getAuthSession } from "../utils/authSession.js";
import { formatPrice } from "../utils/productFormat.js";
import "../styles/home.css";
import "../styles/orders.css";

const FILTERS = [
  { value: "all", label: "All", completed: undefined },
  { value: "pending", label: "Waiting", completed: false },
  { value: "delivered", label: "Delivered", completed: true },
];

// Badge plus a dropdown with the one allowed next status (SCRUM-133).
// Orders cannot go backwards, so delivered/cancelled rows only show the badge.
export function StatusControl({ delivery, token, onChanged, onStale }) {
  const next = nextStatus(delivery.status);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleChange(event) {
    const value = event.target.value;
    if (!value) return;
    setSaving(true);
    setError("");
    try {
      const result = await updateOrderStatus(token, delivery.deliveryId, value);
      onChanged(delivery.deliveryId, result.status);
    } catch (err) {
      if (err.status === 409) {
        // The order changed elsewhere: show why and reload the list.
        onStale?.(err.message);
      }
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="delivery-status-cell">
      <StatusBadge status={delivery.status} />
      {next && token && (
        <select
          className="delivery-status-select"
          aria-label={`Update status of order ${delivery.deliveryId}`}
          value=""
          disabled={saving}
          onChange={handleChange}
        >
          <option value="">Update status…</option>
          <option value={next}>Mark as {statusLabel(next)}</option>
        </select>
      )}
      {error && (
        <p className="delivery-status-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

// Groups the per-product rows by order (deliveryId), keeping the order they arrived in.
export function groupByOrder(deliveries) {
  const groups = new Map();
  for (const row of deliveries) {
    if (!groups.has(row.deliveryId)) groups.set(row.deliveryId, []);
    groups.get(row.deliveryId).push(row);
  }
  return [...groups.values()];
}

// One table row per product, but the order-level cells (delivery ID, customer, address
// and status) span all of an order's products, so each order has a single status control.
export function DeliveryTable({ deliveries, token, onChanged, onStale }) {
  const orders = groupByOrder(deliveries);

  return (
    <div className="delivery-table-wrap" role="region" aria-label="Deliveries table" tabIndex={0}>
      <table className="delivery-table">
        <thead>
          <tr>
            <th scope="col">Delivery ID</th>
            <th scope="col">Customer ID</th>
            <th scope="col">Product ID</th>
            <th scope="col">Product</th>
            <th scope="col">Qty</th>
            <th scope="col">Total price</th>
            <th scope="col">Delivery address</th>
            <th scope="col" className="delivery-status-column">Status</th>
          </tr>
        </thead>
        {/* one tbody per order, so hover, focus and the separating line cover the whole order */}
        {orders.map((items) => {
          const first = items[0];
          const span = items.length;
          return (
            <tbody key={first.deliveryId}>
              {items.map((row, index) => (
                <tr key={`${row.productId}-${index}`}>
                  {index === 0 && <td rowSpan={span}>#{first.deliveryId}</td>}
                  {index === 0 && <td rowSpan={span}>{first.customerId}</td>}
                  <td>{row.productId}</td>
                  <td>{row.productName}</td>
                  <td>{row.quantity}</td>
                  <td>{formatPrice(row.totalPrice)}</td>
                  {index === 0 && <td rowSpan={span}>{first.deliveryAddress}</td>}
                  {index === 0 && (
                    <td rowSpan={span} className="delivery-status-column">
                      <StatusControl
                        delivery={first}
                        token={token}
                        onChanged={onChanged}
                        onStale={onStale}
                      />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

export default function Deliveries({ embedded = false }) {
  const [session] = useState(getAuthSession);
  const isManager = session?.user?.role === "PRODUCT_MANAGER";
  const [filter, setFilter] = useState("all");
  const [deliveries, setDeliveries] = useState([]);
  const [status, setStatus] = useState(isManager ? "loading" : session ? "forbidden" : "guest");
  const [errorMessage, setErrorMessage] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  // One order can have several rows (one per product): update them all, then
  // drop rows that no longer match the active filter (e.g. a row marked
  // Delivered must leave the "Waiting" list).
  function handleChanged(orderId, newStatus) {
    const { completed } = FILTERS.find((item) => item.value === filter);
    setDeliveries((rows) =>
      rows
        .map((row) =>
          row.deliveryId === orderId
            ? { ...row, status: newStatus, completed: newStatus === "DELIVERED" }
            : row,
        )
        .filter((row) => completed === undefined || row.completed === completed),
    );
  }

  useEffect(() => {
    if (!session) {
      window.location.replace("/sign-in");
      return undefined;
    }
    if (!isManager) return undefined;

    const controller = new AbortController();
    const { completed } = FILTERS.find((item) => item.value === filter);

    getDeliveries(session.token, { completed, signal: controller.signal })
      .then((rows) => {
        setDeliveries(rows);
        setStatus("ready");
      })
      .catch((error) => {
        if (error.name === "AbortError") return;
        if (error.status === 401) {
          if (expireAuthSession(session.token)) window.location.replace("/sign-in");
          return;
        }
        if (error.status === 403) {
          setStatus("forbidden");
          return;
        }
        setErrorMessage(error.message);
        setStatus("error");
      });

    return () => controller.abort();
  }, [session, isManager, filter, reloadKey]);

  function retry() {
    setStatus("loading");
    setReloadKey((key) => key + 1);
  }

  const content = (
      <>
        <h1>Delivery list</h1>
        {isManager && (
          <p className="delivery-intro">
            The products customers have ordered and where to send them. Update each order&apos;s
            status as it ships and arrives.
          </p>
        )}
        {status === "forbidden" && (
          <p className="orders-state" role="alert">
            Only product managers can see the delivery list.
          </p>
        )}
        {status === "guest" && (
          <p className="orders-state" role="status">
            Redirecting to <a href="/sign-in">sign in</a>…
          </p>
        )}
        {(status === "loading" || status === "ready" || status === "error") && (
          <div className="delivery-filters" role="group" aria-label="Filter deliveries">
            {FILTERS.map((item) => (
              <button
                key={item.value}
                type="button"
                className={filter === item.value ? "is-active" : ""}
                aria-pressed={filter === item.value}
                onClick={() => {
                  // the selected filter only reloads after a failure; otherwise nothing
                  // would be fetched and the page would stay on loading
                  if (item.value === filter && status !== "error") return;
                  setStatus("loading");
                  setFilter(item.value);
                  setReloadKey((key) => key + 1);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
        {status === "loading" && (
          <p className="orders-state" role="status">Loading deliveries…</p>
        )}
        {status === "error" && (
          <>
            <p className="orders-state" role="alert">{errorMessage}</p>
            <RetryButton onClick={retry} />
          </>
        )}
        {status === "ready" && deliveries.length === 0 && (
          <p className="orders-state">No deliveries match this filter.</p>
        )}
        {status === "ready" && deliveries.length > 0 && (
          <DeliveryTable
            deliveries={deliveries}
            token={session.token}
            onChanged={handleChanged}
            onStale={() => setReloadKey((key) => key + 1)}
          />
        )}
      </>
  );

  if (embedded) return content;

  return (
    <div className="vinyl-site orders-site atelier-storefront">
      <NavBar />
      <main className="orders-page orders-page-wide">{content}</main>
      <Footer />
    </div>
  );
}
