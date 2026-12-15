// Display helpers for return request statuses (SCRUM-241).

const RETURN_STATUS_LABELS = {
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};

export function returnStatusLabel(status) {
  return RETURN_STATUS_LABELS[status] ?? String(status ?? "Unknown");
}

// CSS modifier for the badge, e.g. "approved".
export function returnStatusClass(status) {
  return String(status ?? "unknown").toLowerCase();
}

// Only used to skip asking the server about old orders. It is deliberately a little longer
// than the 30-day return period: the server decides what can really be returned.
const RECENT_ORDER_DAYS = 32;

export function isRecentOrder(createdAt, now = Date.now()) {
  const placed = new Date(createdAt).getTime();
  return Number.isFinite(placed) && now - placed <= RECENT_ORDER_DAYS * 24 * 60 * 60 * 1000;
}
