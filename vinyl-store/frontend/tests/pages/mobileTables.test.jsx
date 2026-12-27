// The staff tables scroll sideways on phones and keep their actions in view (SCRUM-222).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { DeliveryTable } from "../../src/pages/deliveries.jsx";
import { InvoiceTable } from "../../src/pages/managerInvoices.jsx";

const read = (file) => readFileSync(resolve(process.cwd(), "src/styles", file), "utf8");

const rows = [
  { deliveryId: 2, customerId: 5, productId: 17, productName: "Post", quantity: 1,
    totalPrice: 1690, deliveryAddress: "Test Street 1", status: "PROCESSING" },
  { deliveryId: 2, customerId: 5, productId: 7, productName: "L.A. Woman", quantity: 1,
    totalPrice: 1650, deliveryAddress: "Test Street 1", status: "PROCESSING" },
];

const invoices = [
  { id: 1, invoiceNumber: "INV-1", orderId: 1, issuedAt: "2026-12-01T10:00:00.000Z",
    totalAmount: 1650, customer: { name: "Ada", lastname: "Lovelace" } },
];

test("the deliveries table is a region a keyboard user can focus and scroll", () => {
  render(<DeliveryTable deliveries={rows} token="t" />);
  expect(screen.getByRole("region", { name: "Deliveries table" })).toHaveAttribute("tabindex", "0");
});

test("only the status column is pinned, also when an order spans several rows", () => {
  const { container } = render(<DeliveryTable deliveries={rows} token="t" />);
  const pinned = [...container.querySelectorAll(".delivery-status-column")];

  expect(pinned.map((cell) => cell.tagName)).toEqual(["TH", "TD"]);
  expect(within(pinned[1]).getByRole("combobox")).toBeVisible();
});

test("the invoice action is in the pinned column of a focusable region", () => {
  const { container } = render(<InvoiceTable invoices={invoices} onOpen={() => {}} />);

  expect(screen.getByRole("region", { name: "Invoices table" })).toHaveAttribute("tabindex", "0");
  expect(container.querySelector("td.invoice-action-column")).toContainElement(
    screen.getByRole("button", { name: "View or print INV-1" }),
  );
});

test.each([
  ["orders.css", ".delivery-table .delivery-status-column"],
  ["managerInvoices.css", ".invoice-table .invoice-action-column"],
])("%s pins the column only on phones", (file, selector) => {
  const [wide, ...media] = read(file).split("@media ");
  const phone = media.filter((block) => block.startsWith("(max-width: 700px)")).join("");

  expect(phone).toContain(selector);
  expect(phone).toMatch(/position: sticky;/);
  expect(wide).not.toContain(selector);
});
