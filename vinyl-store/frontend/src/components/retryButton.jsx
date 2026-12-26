// Loads a page's data again after it failed, styled like the wish list's retry.
import "../styles/retry.css";

export default function RetryButton({ onClick }) {
  return (
    <button type="button" className="account-secondary-button retry-button" onClick={onClick}>
      Retry
    </button>
  );
}
