import { act, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import NavBar from "../../../src/components/layout/navBar.jsx";
import { clearAuthSession, saveAuthSession } from "../../../src/utils/authSession.js";

test.each(["PRODUCT_MANAGER", "SALES_MANAGER", "SUPPORT_AGENT"])(
  "hides the cart for %s and restores it after sign-out",
  (role) => {
    clearAuthSession();
    render(<NavBar />);
    const cart = () => screen.queryByRole("link", { name: /shopping cart/i });
    expect(cart()).toBeVisible();

    act(() => saveAuthSession({ token: "staff-token", user: { id: 1, role } }));
    expect(cart()).toBeNull();

    act(() => clearAuthSession());
    expect(cart()).toBeVisible();
  },
);

test("shows the search clear button only when the field contains text", () => {
  render(<NavBar />);
  const search = screen.getByRole("searchbox", { name: "Search records" });
  const clearButton = () => screen.queryByRole("button", { name: "Clear search" });

  expect(clearButton()).toBeNull();
  fireEvent.change(search, { target: { value: "Jazz" } });
  expect(clearButton()).toBeVisible();

  fireEvent.click(clearButton());
  expect(search).toHaveValue("");
  expect(search).toHaveFocus();
  expect(clearButton()).toBeNull();
});
