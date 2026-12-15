// Sales manager refund queue (SCRUM-243): the return requests customers sent, filtered by
// status. A pending one can be approved (the customer is refunded and the records go back
// in stock) or rejected. Either decision is final, so it is confirmed first.
import { useEffect, useState } from "react";
import { ReturnBadge } from "../components/returns/returnRequestList.jsx";
import { getReturnRequests, reviewReturnRequest } from "../services/returnsApi.js";
import { expireAuthSession, getAuthSession } from "../utils/authSession.js";
import { formatOrderDate } from "../utils/orderStatus.js";
import { formatPrice } from "../utils/productFormat.js";
import { returnStatusLabel } from "../utils/returnStatus.js";
import "../styles/managerReturns.css";

const FILTERS = ["PENDING", "APPROVED", "REJECTED"];

const EMPTY_MESSAGES = {
  PENDING: "No return requests are waiting for review.",
  APPROVED: "No return requests have been approved yet.",
  REJECTED: "No return requests have been rejected yet.",
};

function confirmQuestion(request, decision) {
  const who = request.customer?.name ?? "the customer";
  return decision === "APPROVED"
    ? `Refund ${formatPrice(request.refundAmount)} to ${who} and put ${request.quantity} back in stock?`
    : `Reject this return from ${who}? They cannot ask for these copies again.`;
}

// What the manager is told once the server has saved the decision.
function decisionMessage(result) {
  const item = `${result.quantity} × ${result.productName}`;
  if (result.status !== "APPROVED") return `Rejected the return of ${item}.`;
  const refunded = `Approved the return of ${item}: ${formatPrice(result.refundAmount)} refunded.`;
  return result.emailSent === false
    ? `${refunded} The email to the customer could not be sent.`
    : refunded;
}

function ReturnCard({ request, choice, busy, onChoose, onCancel, onConfirm }) {
  const item = `${request.quantity} × ${request.productName}`;
  const pending = request.status === "PENDING";

  return (
    <li className="return-card">
      <div className="return-card-header">
        <h2>{item}</h2>
        <ReturnBadge status={request.status} />
      </div>
      <dl className="return-card-details">
        <div>
          <dt>Customer</dt>
          <dd>{request.customer?.name ?? "—"}</dd>
          <dd className="return-card-email">{request.customer?.email}</dd>
        </div>
        <div>
          <dt>Order</dt>
          <dd>#{request.orderId}</dd>
        </div>
        <div>
          <dt>Requested</dt>
          <dd>{formatOrderDate(request.requestedAt)}</dd>
        </div>
        <div>
          <dt>{request.status === "REJECTED" ? "Refund asked" : "Refund"}</dt>
          <dd>{formatPrice(request.refundAmount)}</dd>
          {request.cardLast4 && <dd>Card ending {request.cardLast4}</dd>}
        </div>
        {!pending && (
          <div>
            <dt>{returnStatusLabel(request.status)}</dt>
            <dd>{formatOrderDate(request.resolvedAt)}</dd>
            {request.resolvedBy && <dd>by {request.resolvedBy.name}</dd>}
          </div>
        )}
      </dl>
      <p className="return-card-reason">
        {request.reason ? `Reason: ${request.reason}` : "No reason given."}
      </p>

      {pending && !choice && (
        <div className="return-card-actions">
          <button
            type="button"
            className="return-approve"
            aria-label={`Approve return of ${item} from order #${request.orderId}`}
            disabled={busy}
            onClick={() => onChoose("APPROVED")}
          >
            Approve
          </button>
          <button
            type="button"
            className="return-reject"
            aria-label={`Reject return of ${item} from order #${request.orderId}`}
            disabled={busy}
            onClick={() => onChoose("REJECTED")}
          >
            Reject
          </button>
        </div>
      )}
      {pending && choice && (
        <div className="return-card-actions" role="group" aria-label="Confirm decision">
          <p>{confirmQuestion(request, choice)}</p>
          <button
            type="button"
            className={choice === "APPROVED" ? "return-approve" : "return-reject"}
            disabled={busy}
            onClick={onConfirm}
            autoFocus
          >
            {busy ? "Saving…" : choice === "APPROVED" ? "Yes, approve" : "Yes, reject"}
          </button>
          <button type="button" className="return-reject" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
        </div>
      )}
    </li>
  );
}

export default function ManagerReturns() {
  const [session] = useState(getAuthSession);
  const isSalesManager = session?.user?.role === "SALES_MANAGER";
  const [filter, setFilter] = useState("PENDING");
  const [requests, setRequests] = useState([]);
  const [status, setStatus] = useState(isSalesManager ? "loading" : session ? "forbidden" : "guest");
  const [errorMessage, setErrorMessage] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  // The decision waiting for "Yes": { id, status }.
  const [chosen, setChosen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    if (!session) {
      window.location.replace("/sign-in");
      return undefined;
    }
    if (!isSalesManager) return undefined;

    const controller = new AbortController();

    getReturnRequests(session.token, filter, controller.signal)
      .then((rows) => {
        setRequests(Array.isArray(rows) ? rows : []);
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
  }, [session, isSalesManager, filter, reloadKey]);

  function showFilter(next) {
    setChosen(null);
    setNotice("");
    setActionError("");
    if (next === filter && status !== "error") return;
    setStatus("loading");
    setFilter(next);
    setReloadKey((key) => key + 1);
  }

  function choose(id, decision) {
    setNotice("");
    setActionError("");
    setChosen({ id, status: decision });
  }

  async function confirmDecision() {
    const { id, status: decision } = chosen;
    setBusy(true);
    try {
      const result = await reviewReturnRequest(session.token, id, decision);
      setRequests((current) => current.filter((request) => request.id !== id));
      setNotice(decisionMessage(result));
    } catch (error) {
      if (error.status === 401) {
        if (expireAuthSession(session.token)) window.location.replace("/sign-in");
        return;
      }
      setActionError(error.message);
      // Somebody else decided it first, or it no longer exists: fetch the queue again.
      if (error.status === 404 || error.status === 409) setReloadKey((key) => key + 1);
    } finally {
      setBusy(false);
      setChosen(null);
    }
  }

  return (
    <section className="manager-returns">
      <h1>Return requests</h1>

      {status === "forbidden" && (
        <p className="orders-state" role="alert">Only sales managers can review return requests.</p>
      )}
      {status === "guest" && (
        <p className="orders-state" role="status">
          Redirecting to <a href="/sign-in">sign in</a>…
        </p>
      )}

      {isSalesManager && (
        <div className="returns-filter" role="group" aria-label="Show requests by status">
          {FILTERS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              disabled={busy}
              onClick={() => showFilter(value)}
            >
              {returnStatusLabel(value)}
            </button>
          ))}
        </div>
      )}

      {notice && <p className="returns-notice" role="status">{notice}</p>}
      {actionError && <p className="returns-action-error" role="alert">{actionError}</p>}

      {status === "loading" && <p className="orders-state" role="status">Loading return requests…</p>}
      {status === "error" && <p className="orders-state" role="alert">{errorMessage}</p>}
      {status === "ready" && requests.length === 0 && (
        <p className="orders-state">{EMPTY_MESSAGES[filter]}</p>
      )}
      {status === "ready" && requests.length > 0 && (
        <ul className="return-queue" aria-label={`${returnStatusLabel(filter)} return requests`}>
          {requests.map((request) => (
            <ReturnCard
              key={request.id}
              request={request}
              choice={chosen?.id === request.id ? chosen.status : null}
              busy={busy}
              onChoose={(decision) => choose(request.id, decision)}
              onCancel={() => setChosen(null)}
              onConfirm={confirmDecision}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
