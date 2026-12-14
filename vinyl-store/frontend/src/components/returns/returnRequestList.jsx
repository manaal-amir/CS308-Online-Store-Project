// The return requests already sent for an order, with their status (SCRUM-241).
import { formatOrderDate } from "../../utils/orderStatus.js";
import { formatPrice } from "../../utils/productFormat.js";
import { returnStatusClass, returnStatusLabel } from "../../utils/returnStatus.js";

export function ReturnBadge({ status, prefix = "" }) {
  return (
    <span className={`return-status return-status-${returnStatusClass(status)}`}>
      {prefix ? `${prefix} ${returnStatusLabel(status).toLowerCase()}` : returnStatusLabel(status)}
    </span>
  );
}

// What the money line says depends on the decision. Nothing is paid back for a rejection.
function refundText({ status, refundAmount }) {
  if (status === "APPROVED") return `${formatPrice(refundAmount)} refunded`;
  if (status === "PENDING") return `${formatPrice(refundAmount)} if approved`;
  return "No refund";
}

export default function ReturnRequestList({ requests }) {
  return (
    <ul className="return-list" aria-label="Your return requests">
      {requests.map((request) => (
        <li key={request.id}>
          <span className="return-list-name">
            {request.quantity} × {request.productName}
          </span>
          <span className="return-list-date">Requested {formatOrderDate(request.requestedAt)}</span>
          <ReturnBadge status={request.status} />
          <span className="return-list-refund">{refundText(request)}</span>
        </li>
      ))}
    </ul>
  );
}
