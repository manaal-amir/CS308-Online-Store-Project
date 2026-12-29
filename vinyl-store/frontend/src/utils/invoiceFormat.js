// Text helpers shared by the staff invoices table and the printable invoice.

export function customerName(customer) {
  return [customer?.name, customer?.lastname].filter(Boolean).join(" ") || "—";
}

// The API filters by UTC days, so the issue date is shown in UTC too. Otherwise an invoice
// issued late in the evening UTC would show the next day and look outside the chosen range.
export function formatIssuedDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

// Adds up the totals in whole kuruş so decimals never drift (0.1 + 0.2 problems).
export function sumInvoiceTotals(invoices) {
  const cents = invoices.reduce(
    (sum, invoice) => sum + Math.round(Number(invoice.totalAmount || 0) * 100),
    0,
  );
  return cents / 100;
}

// Returns an error message when the range makes no sense, otherwise "".
export function validateRange(from, to) {
  if (from && to && from > to) return "The start date must be on or before the end date.";
  return "";
}
