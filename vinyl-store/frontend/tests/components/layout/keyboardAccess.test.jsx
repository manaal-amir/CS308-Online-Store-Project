// Tests for keyboard access in the navbar (SCRUM-215).
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import NavBar from "../../../src/components/layout/navBar.jsx";

const menuButton = () => screen.getByRole("button", { name: "Toggle navigation" });

function renderPage() {
  return render(
    <>
      <NavBar />
      <main>
        <a href="/shop">First link in the page</a>
      </main>
    </>,
  );
}

test("Escape closes the mobile menu and returns focus to its button", () => {
  renderPage();
  fireEvent.click(menuButton());
  expect(menuButton()).toHaveAttribute("aria-expanded", "true");
  screen.getByRole("link", { name: "Shop" }).focus();

  fireEvent.keyDown(document.activeElement, { key: "Escape" });

  expect(menuButton()).toHaveAttribute("aria-expanded", "false");
  expect(menuButton()).toHaveFocus();
});

test("other keys leave the menu open", () => {
  renderPage();
  fireEvent.click(menuButton());

  fireEvent.keyDown(document.body, { key: "a" });

  expect(menuButton()).toHaveAttribute("aria-expanded", "true");
});

test("Escape does not steal focus when the menu is closed", () => {
  renderPage();
  const link = screen.getByRole("link", { name: "First link in the page" });
  link.focus();

  fireEvent.keyDown(link, { key: "Escape" });

  expect(link).toHaveFocus();
});

test("Skip to content is the first link in the navbar", () => {
  renderPage();
  expect(screen.getAllByRole("link")[0]).toHaveTextContent("Skip to content");
});

test("Skip to content moves focus to the main part of the page", () => {
  renderPage();

  fireEvent.click(screen.getByRole("link", { name: "Skip to content" }));

  expect(screen.getByRole("main")).toHaveFocus();
});
