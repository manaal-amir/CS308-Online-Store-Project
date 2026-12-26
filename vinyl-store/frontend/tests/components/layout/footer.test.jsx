// The footer (SCRUM-86 design pass): shop, help and account links, and a chat link for people who have the chat.
import { afterEach, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import Footer from "../../../src/components/layout/footer.jsx";
import { clearAuthSession, saveAuthSession } from "../../../src/utils/authSession.js";

const tokenFor = (role) => {
  const payload = btoa(JSON.stringify({ id: 1, role, exp: Math.floor(Date.now() / 1000) + 3600 }));
  return { token: `x.${payload}.y`, user: { id: 1, email: "a@b.co", role } };
};

afterEach(() => {
  cleanup();
  clearAuthSession();
});

test("has the shop, help and account link groups", () => {
  render(<Footer />);

  expect(screen.getByRole("heading", { name: "Shop" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Help" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Account" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "All records" }).getAttribute("href")).toBe("/shop");
  expect(screen.getByRole("link", { name: "Wishlist" }).getAttribute("href")).toBe("/wishlist");
});

test("has no newsletter link while the newsletter is only a coming soon note", () => {
  render(<Footer />);

  expect(screen.queryByRole("link", { name: /newsletter/i })).toBeNull();
});

test("the chat link opens the support chat for guests", () => {
  const opened = vi.fn();
  window.addEventListener("support-chat:open", opened);
  render(<Footer />);

  fireEvent.click(screen.getByRole("button", { name: "Chat with us" }));

  expect(opened).toHaveBeenCalledTimes(1);
  window.removeEventListener("support-chat:open", opened);
});

test("customers get the chat link, staff do not because they have no chat launcher", () => {
  saveAuthSession(tokenFor("CUSTOMER"));
  const { unmount } = render(<Footer />);
  expect(screen.getByRole("button", { name: "Chat with us" })).toBeTruthy();
  unmount();

  saveAuthSession(tokenFor("SALES_MANAGER"));
  render(<Footer />);
  expect(screen.queryByRole("button", { name: "Chat with us" })).toBeNull();
});

test("signed in customers see their account link instead of sign in and sign up", () => {
  saveAuthSession(tokenFor("CUSTOMER"));
  render(<Footer />);

  expect(screen.getByRole("link", { name: "My account" }).getAttribute("href")).toBe("/profile");
  expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Create account" })).toBeNull();
});

test("switches to the account link as soon as someone signs in, without a reload", () => {
  render(<Footer />);
  expect(screen.getByRole("link", { name: "Sign in" })).toBeTruthy();

  act(() => saveAuthSession(tokenFor("CUSTOMER")));

  expect(screen.getByRole("link", { name: "My account" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
});
