// Where a user is sent back to after signing in. Only known pages are allowed, so a
// crafted link such as /sign-in?returnTo=https://evil.example cannot send people away.
const ALLOWED_RETURN_PATHS = [
  /^\/(?:checkout|profile|wishlist|account-settings|orders)$/,
  /^\/(?:invoice|orders|product)\/\d+\/?$/,
  // The staff panel and any one of its tabs (deliveries, catalogue, comments, invoices, genres...),
  // so a new tab does not need this list changed to come back to it after signing in.
  /^\/manager(?:\/[a-z-]+)?\/?$/,
];

export function isSafeReturnTo(path) {
  return ALLOWED_RETURN_PATHS.some((pattern) => pattern.test(path));
}

// Reads ?returnTo= from the sign-in page address and returns it only when it is allowed.
export function getSafeReturnTo(search = window.location.search) {
  const returnTo = new URLSearchParams(search).get("returnTo") || "";
  return isSafeReturnTo(returnTo) ? returnTo : null;
}

// Address of the sign-in page that comes back to `returnTo` afterwards.
export function signInPath(returnTo) {
  return `/sign-in?${new URLSearchParams({ returnTo })}`;
}
