// The line above the "Send return request" button.
import { formatPrice } from "./productFormat.js";

// "A", "A and B", "A, B and C".
function joinNames(names) {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

// What the customer is about to ask for, so a wrong quantity is caught before sending. The
// refund is added up in whole kuruş, and left out if a price is missing.
export function summaryText(selected) {
  if (selected.length === 0) return "";
  const asking = joinNames(selected.map((item) => `${item.quantity} × ${item.productName}`));
  if (selected.some((item) => !Number.isFinite(Number(item.unitPrice)))) {
    return `You are asking to return ${asking}.`;
  }
  const cents = selected.reduce(
    (sum, item) => sum + Math.round(Number(item.unitPrice) * 100) * item.quantity,
    0,
  );
  return `You are asking to return ${asking}. ${formatPrice(cents / 100)} refunded if approved.`;
}
