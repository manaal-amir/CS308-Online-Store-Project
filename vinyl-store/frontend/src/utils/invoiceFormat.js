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
