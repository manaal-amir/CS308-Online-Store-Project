// Tests for the navigation labels and links (SCRUM-216).
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import App from "../../../src/App.jsx";
import Footer from "../../../src/components/layout/footer.jsx";
import NavBar from "../../../src/components/layout/navBar.jsx";

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

test("the navbar's About link opens the Our Story page", () => {
  render(<NavBar />);
  expect(screen.getByRole("link", { name: "About" })).toHaveAttribute("href", "/about");
});

test("the footer's About link opens the Our Story page", () => {
  render(<Footer />);
  expect(screen.getByRole("link", { name: "About us" })).toHaveAttribute("href", "/about");
});

test("desktop and expanded mobile navigation omit Newsletter and Magazine", () => {
  render(<NavBar />);
  expect(screen.queryByRole("link", { name: /newsletter/i })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Toggle navigation" }));
  expect(screen.queryByRole("link", { name: /newsletter/i })).toBeNull();
  expect(screen.queryByRole("link", { name: /magazine/i })).toBeNull();
});

test("/about shows the full story", () => {
  window.history.replaceState(null, "", "/about");
  render(<App />);
  expect(screen.getByRole("heading", { level: 1, name: "An album at a time." })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Why we started VINYL" })).toBeVisible();
});
