// The order list shows a few covers and how many records each order has (SCRUM-86 design pass).
import { afterEach, expect, test } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { OrderList } from "../../src/pages/orders.jsx";

afterEach(cleanup);

const order = {
  id: 8,
  status: "DELIVERED",
  createdAt: "2026-12-07T10:00:00Z",
  total: 5430,
  itemCount: 3,
  covers: [
    { name: "Starboy", imageUrl: "/starboy.png" },
    { name: "Led Zeppelin II", imageUrl: null },
  ],
};

test("shows the covers and the record count next to the order number", () => {
  const { container } = render(<OrderList orders={[order]} />);

  expect(screen.getByText("Order #8")).toBeTruthy();
  expect(screen.getByText(/3 records/)).toBeTruthy();
  expect(container.querySelectorAll(".order-row-cover")).toHaveLength(2);
  expect(container.querySelector(".order-row-cover img").getAttribute("src")).toBe("/starboy.png");
  //a record without a cover shows its first letter instead of a broken image
  expect(container.querySelector(".order-row-cover-blank").textContent).toBe("L");
});

test("the covers are hidden from screen readers, the text already names the order", () => {
  const { container } = render(<OrderList orders={[order]} />);

  expect(container.querySelector(".order-row-covers").getAttribute("aria-hidden")).toBe("true");
});

test("says record, not records, for one", () => {
  render(<OrderList orders={[{ ...order, itemCount: 1, covers: [] }]} />);

  expect(screen.getByText(/1 record$/)).toBeTruthy();
});

test("older orders without covers still show as before", () => {
  const { container } = render(<OrderList orders={[{ id: 2, status: "PROCESSING", createdAt: "2026-12-01T10:00:00Z", total: 100 }]} />);

  expect(screen.getByText("Order #2")).toBeTruthy();
  expect(container.querySelectorAll(".order-row-cover")).toHaveLength(0);
});
