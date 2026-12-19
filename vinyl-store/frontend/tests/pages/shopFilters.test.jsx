// On phones the shop's filters sit behind a Filters button, so the records come first (SCRUM-87 design pass).
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Shop from "../../src/pages/shop.jsx";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderShop() {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [] }));
  return render(<Shop />);
}

test("the filters start closed and the button opens and closes them", () => {
  const { container } = renderShop();
  const toggle = screen.getByRole("button", { name: "Filters" });
  const sidebar = container.querySelector("#record-filters");

  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(toggle.getAttribute("aria-controls")).toBe("record-filters");
  expect(sidebar.classList.contains("is-open")).toBe(false);

  fireEvent.click(toggle);
  expect(screen.getByRole("button", { name: "Hide filters" }).getAttribute("aria-expanded")).toBe("true");
  expect(sidebar.classList.contains("is-open")).toBe(true);

  fireEvent.click(screen.getByRole("button", { name: "Hide filters" }));
  expect(sidebar.classList.contains("is-open")).toBe(false);
});

test("the button shows how many filters are on", () => {
  renderShop();

  fireEvent.click(screen.getByRole("button", { name: "Filters" }));
  fireEvent.click(screen.getByRole("radio", { name: "In stock" }));

  expect(screen.getByRole("button", { name: /Hide filters/ }).textContent).toBe("Hide filters1");
});
