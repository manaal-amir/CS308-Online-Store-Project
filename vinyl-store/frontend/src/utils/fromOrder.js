// When the customer opened this record from one of their orders, the back link returns
// to that order instead of the catalogue. Only a plain order number is accepted.
export function getFromOrder(search = window.location.search) {
  const value = new URLSearchParams(search).get("fromOrder") || "";
  return /^\d+$/.test(value) ? value : null;
}
