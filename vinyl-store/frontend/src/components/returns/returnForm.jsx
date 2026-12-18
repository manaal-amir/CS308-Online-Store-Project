// Choose which records of an order to send back, and how many of each (SCRUM-241).
import { useState } from "react";
import { summaryText } from "../../utils/returnSummary.js";

export const MAX_REASON_LENGTH = 500;

export default function ReturnForm({ items, submitting, onSubmit, onCancel }) {
  const [quantities, setQuantities] = useState({});
  const [reason, setReason] = useState("");

  const selected = items
    .map((item) => ({ ...item, quantity: quantities[item.orderItemId] ?? 0 }))
    .filter((item) => item.quantity > 0);

  function handleSubmit(event) {
    event.preventDefault();
    if (selected.length === 0 || submitting) return;
    onSubmit(selected, reason.trim());
  }

  return (
    <form className="return-form" onSubmit={handleSubmit}>
      <ul className="return-form-items">
        {items.map((item) => (
          <li key={item.orderItemId}>
            <label htmlFor={`return-quantity-${item.orderItemId}`}>{item.productName}</label>
            <select
              id={`return-quantity-${item.orderItemId}`}
              aria-label={`Quantity to return of ${item.productName}`}
              value={quantities[item.orderItemId] ?? 0}
              disabled={submitting}
              onChange={(event) =>
                setQuantities((current) => ({
                  ...current,
                  [item.orderItemId]: Number(event.target.value),
                }))
              }
            >
              {Array.from({ length: item.returnableQuantity + 1 }, (_, count) => (
                <option key={count} value={count}>{count}</option>
              ))}
            </select>
            <span className="return-form-limit">of {item.returnableQuantity}</span>
          </li>
        ))}
      </ul>

      <label htmlFor="return-reason">Reason (optional)</label>
      <textarea
        id="return-reason"
        rows={3}
        maxLength={MAX_REASON_LENGTH}
        value={reason}
        disabled={submitting}
        onChange={(event) => setReason(event.target.value)}
      />

      {/* Always on the page, so a screen reader announces it as the quantities change. */}
      <p className="return-form-summary" role="status">{summaryText(selected)}</p>

      <div className="return-form-actions">
        <button
          type="submit"
          className="return-submit-button"
          disabled={selected.length === 0 || submitting}
        >
          {submitting ? "Sending…" : "Send return request"}
        </button>
        <button type="button" className="return-cancel-button" onClick={onCancel} disabled={submitting}>
          Close
        </button>
      </div>
    </form>
  );
}
