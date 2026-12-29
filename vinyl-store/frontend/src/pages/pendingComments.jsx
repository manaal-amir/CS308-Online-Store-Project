
import { useEffect, useState } from "react";
import RetryButton from "../components/retryButton.jsx";
import { getAuthSession } from "../utils/authSession.js";
import {
  getPendingComments,
  reviewPendingComment,
} from "../services/managerCommentsApi.js";
import "../styles/pendingComments.css";

export default function PendingComments() {
  const [session] = useState(getAuthSession);
  const isManager = session?.user?.role === "PRODUCT_MANAGER";

  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(isManager);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [savingId, setSavingId] = useState(null);
  const [rejectingId, setRejectingId] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  // Only a failed load offers Retry; a failed approve or reject keeps the list.
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!isManager) return;

    //loading starts as true, and a reload sets it again where it is asked for
    const controller = new AbortController();

    getPendingComments(session.token, controller.signal)
      .then((items) => {
        setComments(items);
        setError("");
        setLoadFailed(false);
      })
      .catch((err) => {
        if (err.name !== "AbortError") {
          setError(err.message);
          setLoadFailed(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [isManager, session?.token, reloadKey]);

  async function handleReview(commentId, decision) {
    if (savingId !== null) return;

    setSavingId(commentId);
    setError("");
    setNotice("");

    try {
      await reviewPendingComment(session.token, commentId, decision);

      setComments((current) =>
        current.filter((comment) => comment.id !== commentId),
      );

      setNotice(
        decision === "APPROVED"
          ? "Comment approved successfully."
          : "Comment rejected successfully.",
      );
    } catch (err) {
      setError(err.message);

      if (err.status === 409) {
        setLoading(true);
        setReloadKey((key) => key + 1);
      }
    } finally {
      setSavingId(null);
    }
  }

  if (!isManager) {
    return (
      <p className="orders-state" role="alert">
        Only product managers can review comments.
      </p>
    );
  }

  return (
    <section className="pending-comments">
      <h1>Pending Comments</h1>

      <p className="orders-state">
        Review customer comments before they become visible.
      </p>

      {error && <p role="alert" className="comment-review-error">{error}</p>}
      {loadFailed && !loading && (
        <RetryButton
          onClick={() => {
            setError("");
            setLoadFailed(false);
            setLoading(true);
            setReloadKey((key) => key + 1);
          }}
        />
      )}
      {notice && <p role="status" className="comment-review-notice">{notice}</p>}

      {loading ? (
        <p className="orders-state" role="status">
          Loading pending comments...
        </p>
      ) : comments.length === 0 && !error ? (
        <p className="orders-state">No comments waiting for approval.</p>
      ) : (
        <div className="pending-comments-list">
          {comments.map((comment) => (
            <article className="pending-comment-card" key={comment.id}>
              <div className="pending-comment-info">
                <h2>{comment.productName}</h2>
                <p>Product ID: {comment.productId}</p>
                <p>Customer: {comment.author?.name || "Unknown"}</p>
                <p>
                  Submitted:{" "}
                  {new Date(comment.createdAt).toLocaleDateString("en-GB")}
                </p>
              </div>

              <blockquote>{comment.content}</blockquote>


              <div className="pending-comment-actions">
                <button
                  type="button"
                  className="comment-approve"
                  disabled={savingId !== null}
                  onClick={() => handleReview(comment.id, "APPROVED")}
                >
                  {savingId === comment.id ? "Saving..." : "Approve"}
                </button>

                <button
                  type="button"
                  className="comment-reject"
                  disabled={savingId !== null}
                  onClick={() => setRejectingId(comment.id)}
                >
                  Reject
                </button>
              </div>

              {rejectingId === comment.id && (
                <div
                  className="comment-reject-confirmation"
                  role="group"
                  aria-label="Confirm comment rejection"
                >
                  <p>
                    Reject this comment? This action cannot be undone.
                  </p>

                  <button
                    type="button"
                    onClick={() => setRejectingId(null)}
                    disabled={savingId !== null}
                  >
                    Cancel
                  </button>

                  <button
                    type="button"
                    className="comment-reject"
                    disabled={savingId !== null}
                    onClick={() => {
                      setRejectingId(null);
                      handleReview(comment.id, "REJECTED");
                    }}
                  >
                    Confirm rejection
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
