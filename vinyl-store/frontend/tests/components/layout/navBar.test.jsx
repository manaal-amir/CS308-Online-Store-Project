import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import NavBar from "../../../src/components/layout/navBar.jsx";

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
