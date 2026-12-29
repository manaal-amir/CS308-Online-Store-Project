import { afterEach, expect, test } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import App from "../src/App.jsx";
import { clearAuthSession, saveAuthSession } from "../src/utils/authSession.js";

afterEach(() => {
  cleanup();
  clearAuthSession();
  window.history.replaceState({}, "", "/");
});

test.each(["/", "/shop", "/cart", "/sign-in", "/profile", "/missing-page"])(
  "%s offers one support chat launcher to guests",
  (path) => {
    window.history.replaceState({}, "", path);
    render(<App />);

    expect(screen.getAllByRole("button", { name: "Support chat" })).toHaveLength(1);
    expect(screen.queryByRole("region", { name: "Support chat" })).toBeNull();
  },
);

test("customers can open and close the chat shell and regain launcher focus", () => {
  saveAuthSession({ token: "vitest-customer", user: { role: "CUSTOMER" } });
  window.history.replaceState({}, "", "/missing-page");
  render(<App />);

  const launcher = screen.getByRole("button", { name: "Support chat" });
  fireEvent.click(launcher);
  expect(launcher.getAttribute("aria-expanded")).toBe("true");
  const panel = screen.getByRole("region", { name: "Support chat" });
  expect(launcher.getAttribute("aria-controls")).toBe(panel.id);
  const close = screen.getByRole("button", { name: "Close chat" });
  expect(document.activeElement).toBe(close);
  fireEvent.keyDown(close, { key: "Escape" });
  expect(document.activeElement).toBe(launcher);
  expect(launcher.getAttribute("aria-expanded")).toBe("false");

  fireEvent.click(launcher);
  fireEvent.click(screen.getByRole("button", { name: "Close chat" }));
  expect(screen.queryByRole("region", { name: "Support chat" })).toBeNull();
  expect(document.activeElement).toBe(launcher);
});

test.each(["PRODUCT_MANAGER", "SALES_MANAGER", "SUPPORT_AGENT"])(
  "%s cannot open the customer shell after a session change",
  (role) => {
    window.history.replaceState({}, "", "/missing-page");
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Support chat" }));

    act(() => saveAuthSession({ token: "vitest-staff", user: { role } }));
    expect(screen.queryByRole("button", { name: "Support chat" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Support chat" })).toBeNull();
  },
);

test.each(["/manager", "/manager/deliveries", "/manager/missing"])(
  "%s hides support chat even for a guest",
  (path) => {
    window.history.replaceState({}, "", path);
    render(<App />);

    expect(screen.queryByRole("button", { name: "Support chat" })).toBeNull();
  },
);

test.each(["/missing-page", "/product/abc", "/manager/missing"])(
  "%s displays a not-found page",
  (path) => {
    window.history.replaceState({}, "", path);
    render(<App />);

    expect(screen.getByRole("heading", { name: /404.*page not found/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to home" }).getAttribute("href")).toBe("/");
  },
);


test("SCRUM-278 directs the old account settings route to profile", () => {
  window.history.replaceState({}, "", "/account-settings");
  render(<App />);

  expect(window.location.pathname).toBe("/profile");
  expect(screen.getByRole("heading", { name: "Please sign in" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Account Settings" })).toBeNull();
});

test("SCRUM-278 customer Contact our team opens the existing chat panel", () => {
  saveAuthSession({ token: "vitest-customer", user: { id: 8, email: "member@example.com", role: "CUSTOMER" } });
  window.history.replaceState({}, "", "/profile");
  render(<App />);

  const contact = screen.getByRole("button", { name: "Contact our team →" });
  const launcher = screen.getByRole("button", { name: "Support chat" });
  expect(launcher.getAttribute("aria-expanded")).toBe("false");

  fireEvent.click(contact);
  expect(launcher.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByRole("region", { name: "Support chat" })).toBeTruthy();
});
