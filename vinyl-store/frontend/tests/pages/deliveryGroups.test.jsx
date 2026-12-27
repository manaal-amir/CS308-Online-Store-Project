// An order with several products reads as one block in the delivery list.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { DeliveryTable } from "../../src/pages/deliveries.jsx";

const read = (file) => readFileSync(resolve(process.cwd(), "src/styles", file), "utf8");

const row = (deliveryId, productId, productName) => ({
  deliveryId, customerId: 5, productId, productName, quantity: 1, totalPrice: 1650,
  deliveryAddress: "Test Street 1", status: "PROCESSING",
});

const rows = [row(2, 17, "1989"), row(2, 7, "Homogenic"), row(3, 9, "L.A. Woman")];

const groupOf = (name) => screen.getByRole("cell", { name }).closest("tbody");

test("all products of an order share one tbody with the order's details and status", () => {
  render(<DeliveryTable deliveries={rows} token="t" />);
  const order = groupOf("1989");

  expect(groupOf("Homogenic")).toBe(order);
  expect(order).toContainElement(screen.getByRole("cell", { name: "#2" }));
  expect(order).toContainElement(screen.getByRole("combobox", { name: "Update status of order 2" }));
});

test("each order has its own tbody", () => {
  const { container } = render(<DeliveryTable deliveries={rows} token="t" />);

  expect(container.querySelectorAll("tbody")).toHaveLength(2);
  expect(groupOf("L.A. Woman")).not.toBe(groupOf("1989"));
});

test.each([":hover", ":focus-within"])("%s highlights the whole order, not one row", (state) => {
  const css = read("staffPanel.css");

  expect(css).toContain(`.delivery-table tbody${state} td`);
  expect(css).not.toMatch(new RegExp(`delivery-table\\)? tbody tr${state}`));
});

test("orders are separated by a thicker line than the products inside them", () => {
  expect(read("orders.css")).toMatch(
    /\.delivery-table tbody \+ tbody tr:first-child td \{\s*border-top: 2px solid/,
  );
});
