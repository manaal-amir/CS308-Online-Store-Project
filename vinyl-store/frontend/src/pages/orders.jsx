// Order history page (SCRUM-129): the signed-in customer's orders and their status.
import { useEffect, useState } from "react";
import NavBar from "../components/layout/navBar.jsx";
import InvoiceDownload from "../components/invoices/invoiceDownload.jsx";
import Footer from "../components/layout/footer.jsx";
import RetryButton from "../components/retryButton.jsx";
import { getOrders } from "../services/ordersApi.js";
import { ReturnBadge } from "../components/returns/returnRequestList.jsx";
import useOrderReturns from "../hooks/useOrderReturns.js";
import { expireAuthSession, getAuthSession } from "../utils/authSession.js";
import { formatOrderDate, statusClass, statusLabel } from "../utils/orderStatus.js";
import { formatPrice } from "../utils/productFormat.js";
import CoverImage from "../components/records/coverImage.jsx";
import "../styles/home.css";
import "../styles/orders.css";

export function StatusBadge({ status }) {
  return (
    <span className={`order-status order-status-${statusClass(status)}`}>
      {statusLabel(status)}
    </span>
  );
}

export function OrderList({ orders, returns = {}, token }) {
  return (
    <ul className="order-list">
      {orders.map((order) => (
        <li key={order.id}>
          <a className="order-row" href={`/orders/${order.id}`}>
            {/*a few covers so each order is recognisable at a glance, the text says the same for screen readers*/}
            <span className="order-row-covers" aria-hidden="true">
              {(order.covers || []).map((cover, index) => (
                <span className="order-row-cover" key={index}>
                  <CoverImage src={cover.imageUrl} alt="">
                    <span className="order-row-cover-blank">{cover.name?.charAt(0)}</span>
                  </CoverImage>
                </span>
              ))}
            </span>
            <span className="order-row-main">
              <span className="order-row-id">Order #{order.id}</span>
              <span className="order-row-date">
                {formatOrderDate(order.createdAt)}
                {order.itemCount > 0 &&
                  ` · ${order.itemCount} ${order.itemCount === 1 ? "record" : "records"}`}
              </span>
            </span>
            <StatusBadge status={order.status} />
            <span className="order-row-total">{formatPrice(order.total)}</span>
          </a>
          {((token && order.hasInvoice) || returns[order.id]?.canReturn || returns[order.id]?.statuses) && (
            <div className="order-row-returns">
              {token && order.hasInvoice && <InvoiceDownload orderId={order.id} token={token} />}
              {returns[order.id]?.statuses?.map((status) => (
                <ReturnBadge key={status} status={status} prefix="Return" />
              ))}
              {returns[order.id]?.canReturn && (
                <a
                  className="order-return-link"
                  href={`/orders/${order.id}#returns`}
                  aria-label={`Return items from order ${order.id}`}
                >
                  Return items
                </a>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

export default function Orders() {
  const [session] = useState(getAuthSession);
  const [orders, setOrders] = useState([]);
  const [status, setStatus] = useState(session ? "loading" : "guest");
  const [errorMessage, setErrorMessage] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const returns = useOrderReturns(session?.token, orders);

  function retry() {
    setStatus("loading");
    setReloadKey((key) => key + 1);
  }

  useEffect(() => {
    if (!session) {
      // Guests have to sign in before they can see orders (requirement 4).
      window.location.replace("/sign-in");
      return undefined;
    }

    const controller = new AbortController();

    getOrders(session.token, controller.signal)
      .then((items) => {
        setOrders(items);
        setStatus("ready");
      })
      .catch((error) => {
        if (error.name === "AbortError") return;
        if (error.status === 401) {
          // The token expired or is invalid, so sign in again.
          if (expireAuthSession(session.token)) window.location.replace("/sign-in");
          return;
        }
        setErrorMessage(
          error.status === 403
            ? "Only customer accounts have an order history."
            : error.message,
        );
        setStatus("error");
      });

    return () => controller.abort();
  }, [session, reloadKey]);

  return (
    <div className="vinyl-site orders-site atelier-storefront">
      <NavBar />
      <main className="orders-page">
        <h1>My Orders</h1>
        {status === "loading" && (
          <p className="orders-state" role="status">Loading your orders…</p>
        )}
        {status === "guest" && (
          <p className="orders-state" role="status">
            Redirecting to <a href="/sign-in">sign in</a>…
          </p>
        )}
        {status === "error" && (
          <>
            <p className="orders-state" role="alert">{errorMessage}</p>
            <RetryButton onClick={retry} />
          </>
        )}
        {status === "ready" && orders.length === 0 && (
          <p className="orders-state">
            You haven’t placed any orders yet. <a href="/shop">Browse records</a>
          </p>
        )}
        {status === "ready" && orders.length > 0 && (
          <OrderList orders={orders} returns={returns} token={session.token} />
        )}
      </main>
      <Footer />
    </div>
  );
}
