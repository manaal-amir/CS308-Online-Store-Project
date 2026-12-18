// Tests for printing or saving one invoice as PDF (SCRUM-245).
import React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import InvoicePrintView from "../../../src/components/invoices/invoicePrintView.jsx";
import { printInvoice } from "../../../src/utils/printInvoice.js";
import { getInvoice } from "../../../src/services/invoicesApi.js";
import { getAuthSession, saveAuthSession } from "../../../src/utils/authSession.js";
import { formatPrice } from "../../../src/utils/productFormat.js";

vi.mock("../../../src/services/invoicesApi.js", () => ({ getInvoice: vi.fn() }));

const invoice = {
  invoiceNumber: "INV-20261121-00002",
  issuedAt: "2026-11-21T23:08:00.000Z",
  totalAmount: 2800,
  customer: { name: "Ada", lastname: "Lovelace", email: "ada@example.com" },
  deliveryAddress: "1 Analytical Street",
  items: [
    { productName: "Blue Train", model: "LP", quantity: 2, unitPrice: 900, lineTotal: 1800 },
    { productName: "Kind of Blue", quantity: 1, unitPrice: 1000, lineTotal: 1000 },
  ],
};

function open(props = {}) {
  const onClose = vi.fn();
  render(<InvoicePrintView token="sm-token" orderId={5} onClose={onClose} {...props} />);
  return onClose;
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  window.print = vi.fn();
  document.title = "Vinyl Store";
});

afterEach(() => {
  cleanup();
});

describe("InvoicePrintView", () => {
  test("loads the invoice of that order and shows everything on it", async () => {
    getInvoice.mockResolvedValue(invoice);
    open();

    const dialog = screen.getByRole("dialog", { name: "Invoice" });
    expect(await within(dialog).findByRole("heading", { name: "Invoice INV-20261121-00002" })).toBeTruthy();
    for (const text of ["Ada Lovelace", "ada@example.com", "Delivery address: 1 Analytical Street", "Issued (UTC): 21 Nov 2026"]) {
      expect(within(dialog).getByText(text)).toBeTruthy();
    }
    const rows = within(dialog).getAllByRole("row");
    expect(rows[1].textContent).toContain("Blue Train (LP)");
    expect(rows[1].textContent).toContain(formatPrice(1800));
    expect(rows[2].textContent).toContain("Kind of Blue");
    expect(within(dialog).getByText(`Total: ${formatPrice(2800)}`)).toBeTruthy();
    expect(getInvoice).toHaveBeenCalledWith("sm-token", 5, expect.anything());
  });

  test("sits directly in the page body, so printing can hide everything else", async () => {
    getInvoice.mockResolvedValue(invoice);
    open();

    const dialog = await screen.findByRole("dialog");
    expect(dialog.parentElement.className).toBe("invoice-print-root");
    expect(dialog.parentElement.parentElement).toBe(document.body);
  });

  test("cannot be printed until the invoice has loaded", () => {
    getInvoice.mockReturnValue(new Promise(() => {}));
    open();

    expect(screen.getByRole("status").textContent).toBe("Loading invoice…");
    expect(screen.queryByRole("button", { name: "Print or save as PDF" })).toBeNull();
  });

  test("the print button opens the print dialog", async () => {
    getInvoice.mockResolvedValue(invoice);
    open();

    fireEvent.click(await screen.findByRole("button", { name: "Print or save as PDF" }));

    expect(window.print).toHaveBeenCalledTimes(1);
  });

  test("Close and the Escape key both close it", async () => {
    getInvoice.mockResolvedValue(invoice);
    const onClose = open();

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.keyDown(document, { key: "Escape" });

    expect(onClose).toHaveBeenCalledTimes(2);
  });

  test("shows the server's message when the invoice cannot be loaded", async () => {
    getInvoice.mockRejectedValue(Object.assign(new Error("Invoice not found"), { status: 404 }));
    open();

    expect((await screen.findByRole("alert")).textContent).toBe("Invoice not found");
    expect(screen.queryByRole("button", { name: "Print or save as PDF" })).toBeNull();
  });

  test("an expired session (401) is cleared", async () => {
    saveAuthSession({ token: "sm-token", user: { id: 4, role: "SALES_MANAGER" } });
    getInvoice.mockRejectedValue(Object.assign(new Error("Unauthorized"), { status: 401 }));
    open();

    await waitFor(() => expect(getAuthSession()).toBeNull());
  });
});

describe("printInvoice", () => {
  test("uses the invoice number as the file name, then puts the title back", () => {
    let titleWhilePrinting = "";
    window.print = vi.fn(() => {
      titleWhilePrinting = document.title;
    });

    printInvoice("INV-20261121-00002");

    expect(titleWhilePrinting).toBe("INV-20261121-00002");
    expect(document.title).toBe("Vinyl Store");
  });
});
