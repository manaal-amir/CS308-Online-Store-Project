// Returns on the order detail page (SCRUM-241): ask to send records back within 30 days
// of the purchase, and follow each request. The server decides what can be returned.
import { useEffect, useRef, useState } from "react";
import ReturnForm from "./returnForm.jsx";
import ReturnRequestList from "./returnRequestList.jsx";
import { getMyReturns, getReturnOptions, requestReturn } from "../../services/returnsApi.js";
import { expireAuthSession } from "../../utils/authSession.js";
import { formatIssuedDate } from "../../utils/invoiceFormat.js";

export default function ReturnSection({ orderId, token }) {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");
  const [errors, setErrors] = useState([]);
  const section = useRef(null);
  const loaded = data !== null;

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      getReturnOptions(token, orderId, controller.signal),
      getMyReturns(token, controller.signal),
    ])
      .then(([options, mine]) => {
        setData({
          options,
          requests: mine.filter((request) => request.orderId === options.orderId),
        });
        setLoadError("");
      })
      .catch((error) => {
        if (error.name === "AbortError") return;
        if (error.status === 401) {
          if (expireAuthSession(token)) window.location.replace("/sign-in");
          return;
        }
        setLoadError(error.message);
      });

    return () => controller.abort();
  }, [token, orderId, reloadKey]);

  // "Return items" on the order history links to #returns, which appears after loading.
  useEffect(() => {
    if (loaded && window.location.hash === "#returns") section.current?.scrollIntoView?.();
  }, [loaded]);

  // The API takes one product per request, so they are sent one after another.
  async function handleSubmit(selected, reason) {
    setSubmitting(true);
    setNotice("");
    setErrors([]);
    const failed = [];
    let sent = 0;

    for (const item of selected) {
      try {
        await requestReturn(token, {
          orderItemId: item.orderItemId,
          quantity: item.quantity,
          reason,
        });
        sent += 1;
      } catch (error) {
        if (error.status === 401) {
          if (expireAuthSession(token)) window.location.replace("/sign-in");
          return;
        }
        failed.push(`${item.productName}: ${error.message}`);
      }
    }

    setSubmitting(false);
    setFormOpen(false);
    setErrors(failed);
    if (sent > 0) setNotice("Return request sent. A sales manager will review it.");
    // Reload even after a failure: a 409 means the page is showing old numbers.
    setReloadKey((key) => key + 1);
  }

  const options = data?.options;
  const returnable = options?.items.filter((item) => item.returnableQuantity > 0) ?? [];

  return (
    <section ref={section} id="returns" className="returns-section" aria-labelledby="returns-heading">
      <h2 id="returns-heading">Returns</h2>

      {!loaded && !loadError && <p className="returns-note" role="status">Checking returns…</p>}
      {loadError && <p className="returns-error" role="alert">{loadError}</p>}
      {notice && <p className="returns-notice" role="status">{notice}</p>}
      {errors.map((message) => (
        <p key={message} className="returns-error" role="alert">{message}</p>
      ))}

      {data && data.requests.length > 0 && <ReturnRequestList requests={data.requests} />}

      {options && !options.canReturn && <p className="returns-note">{options.blockedReason}</p>}
      {options?.canReturn && !formOpen && (
        <>
          <p className="returns-note">
            You can return records from this order until {formatIssuedDate(options.returnDeadline)}.
          </p>
          <button
            type="button"
            className="return-submit-button"
            onClick={() => {
              setNotice("");
              setErrors([]);
              setFormOpen(true);
            }}
          >
            Return items
          </button>
        </>
      )}
      {options?.canReturn && formOpen && (
        <ReturnForm
          items={returnable}
          submitting={submitting}
          onSubmit={handleSubmit}
          onCancel={() => setFormOpen(false)}
        />
      )}
    </section>
  );
}
