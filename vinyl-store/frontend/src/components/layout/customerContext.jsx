import { useEffect, useState } from "react";
import { formatOrderDate, statusClass, statusLabel } from "../../utils/orderStatus.js";
import { formatPrice } from "../../utils/productFormat.js";

function CustomerDetails({ customer, cart, orders, wishlist }) {
  return (
    <>
      <section>
        <h3>Profile</h3>
        <strong>{customer.name} {customer.lastname}</strong>
        <p>{customer.email}</p>
        <p>{customer.homeAddress || "No address on file."}</p>
      </section>
      <section>
        <h3>Shopping cart</h3>
        {cart.length ? (
          <ul>{cart.map((item, index) => <li key={index}>{item.name} × {item.quantity}</li>)}</ul>
        ) : <p>Cart is empty.</p>}
      </section>
      <section>
        <h3>Recent orders</h3>
        {orders.length ? (
          <ul>
            {orders.map((order) => (
              <li key={order.id}>
                <strong>#{order.id}</strong> · {formatOrderDate(order.createdAt)} · {formatPrice(order.totalPrice)}
                <div><span className={`order-status order-status-${statusClass(order.status)}`}>
                  {statusLabel(order.status)}
                </span></div>
              </li>
            ))}
          </ul>
        ) : <p>No orders yet.</p>}
      </section>
      <section>
        <h3>Wishlist</h3>
        {wishlist.length ? (
          <ul>{wishlist.map((item, index) => <li key={index}>{item.name}</li>)}</ul>
        ) : <p>Wishlist is empty.</p>}
      </section>
    </>
  );
}

export default function CustomerContext({ customerId, context, status, onRetry }) {
  const [timedOut, setTimedOut] = useState(false);
  const waiting = customerId != null && !context && status === "connected";

  //when the wait ends the timeout is cleared while rendering, so the next wait starts fresh
  const [wasWaiting, setWasWaiting] = useState(waiting);
  if (wasWaiting !== waiting) {
    setWasWaiting(waiting);
    if (!waiting) setTimedOut(false);
  }

  useEffect(() => {
    // The server logs context lookup failures without emitting an error.
    if (!waiting || timedOut) return;
    const timer = setTimeout(() => setTimedOut(true), 10000);
    return () => clearTimeout(timer);
  }, [waiting, timedOut]);

  let body;
  if (customerId === null) {
    body = <p>Guest</p>;
  } else if (customerId == null || status === "failed" || status === "disconnected") {
    body = <p role="alert">Customer details unavailable.</p>;
  } else if (context?.failed || (waiting && timedOut)) {
    body = (
      <>
        <p role="alert">Could not load customer details.</p>
        <button type="button" onClick={() => { setTimedOut(false); onRetry(); }}>Retry details</button>
      </>
    );
  } else if (!context) {
    body = <p role="status">Loading customer details…</p>;
  } else {
    body = <CustomerDetails {...context} />;
  }

  return (
    <aside className="support-chat-panel agent-chat customer-context" aria-label="Customer details">
      <h2>Customer details</h2>
      {body}
    </aside>
  );
}
