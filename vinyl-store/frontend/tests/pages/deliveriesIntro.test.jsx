// The deliveries page says what it is for (SCRUM-198).
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import Deliveries from "../../src/pages/deliveries.jsx";
import { saveAuthSession } from "../../src/utils/authSession.js";

const explanation = /where to send them\. Update each order's status/;

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
  localStorage.clear();
});

function openAs(role) {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json([])));
  saveAuthSession({ token: "staff-token", user: { id: 1, role } });
  render(<Deliveries embedded />);
}

test("a product manager sees one line explaining the page under the heading", async () => {
  openAs("PRODUCT_MANAGER");

  const heading = screen.getByRole("heading", { name: "Delivery list" });
  expect(heading.nextElementSibling).toHaveTextContent(explanation);
  await screen.findByText("No deliveries match this filter.");
});

test("someone who cannot use the page does not see the instructions", () => {
  openAs("SALES_MANAGER");

  expect(screen.getByRole("alert")).toBeVisible();
  expect(screen.queryByText(explanation)).toBeNull();
});
