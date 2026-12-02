import { render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import App from "../../src/App.jsx";
import { saveAuthSession } from "../../src/utils/authSession.js";

function openManagerPage(path, role) {
  window.history.replaceState(null, "", path);
  if (role) saveAuthSession({ token: "staff-token", user: { id: 1, role } });
  return render(<App />);
}

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

test("product managers can open deliveries directly and see the active menu item", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json([])));
  openManagerPage("/manager/deliveries", "PRODUCT_MANAGER");

  const menu = within(screen.getByRole("navigation", { name: /staff menu/i }));
  expect(menu.getByRole("link", { name: /overview/i })).toHaveAttribute("href", "/manager");
  expect(menu.getByRole("link", { name: /deliveries/i })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("heading", { name: /delivery list/i })).toBeVisible();
  await screen.findByText(/no deliveries match/i);
});

test("product managers can open Catalogue directly and load record options", async () => {
  const fetchMock = vi.fn(async (url) => Response.json(
    url.endsWith("/options")
      ? { categories: [{ id: 12, name: "Vinyl" }], artists: [], genres: [] }
      : [],
  ));
  vi.stubGlobal("fetch", fetchMock);
  openManagerPage("/manager/catalogue", "PRODUCT_MANAGER");

  const menu = within(screen.getByRole("navigation", { name: /staff menu/i }));
  expect(menu.getByRole("link", { name: /catalogue/i })).toHaveAttribute("aria-current", "page");
  expect(screen.getByRole("heading", { name: /add a record/i })).toBeVisible();
  expect(await screen.findByRole("option", { name: "Vinyl" })).toBeVisible();
  expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/api\/products\/options$/),
    expect.objectContaining({ headers: { Authorization: "Bearer staff-token" } }));
});

test.each(["SALES_MANAGER", "SUPPORT_AGENT"])("%s sees their overview without product tools", (role) => {
  openManagerPage("/manager", role);
  const menu = within(screen.getByRole("navigation", { name: /staff menu/i }));
  expect(menu.getByRole("link", { name: /overview/i })).toHaveAttribute("aria-current", "page");
  expect(menu.queryByRole("link", { name: /catalogue|deliveries|comment/i })).toBeNull();
});

describe.each([
  ["/manager/deliveries", /delivery list/i],
  ["/manager/catalogue", /add a record/i],
])("direct access to %s", (path, protectedHeading) => {
  test.each(["CUSTOMER", "SALES_MANAGER", "SUPPORT_AGENT", "UNKNOWN"])("blocks %s before loading product tools", (role) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    openManagerPage(path, role);
    const main = within(screen.getByRole("main"));
    expect(main.getByRole("alert")).toBeVisible();
    expect(main.queryByRole("heading", { name: protectedHeading })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("prompts signed-out visitors to sign in and preserves the requested page", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    openManagerPage(path);
    const main = within(screen.getByRole("main"));
    const signIn = new URL(main.getByRole("link", { name: /sign in/i }).href);
    expect(signIn.pathname).toBe("/sign-in");
    expect(signIn.searchParams.get("returnTo")).toBe(path);
    expect(main.queryByRole("navigation", { name: /staff menu/i })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
