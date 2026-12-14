// One invoice as a printable document, opened from the staff invoices page (SCRUM-245).
// "Print or save as PDF" uses the browser's print dialog, where "Save as PDF" is one of the choices.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getInvoice } from "../../services/invoicesApi.js";
import { expireAuthSession } from "../../utils/authSession.js";
import { formatPrice } from "../../utils/productFormat.js";
import { customerName, formatIssuedDate } from "../../utils/invoiceFormat.js";
import "../../styles/invoicePrint.css";

export function InvoiceDocument({ invoice }) {
  return (
    <article className="invoice-document">
      <header>
        <p className="invoice-document-brand">VINYL STORE</p>
        <h2 id="invoice-document-title">Invoice {invoice.invoiceNumber}</h2>
        <p>Issued (UTC): {formatIssuedDate(invoice.issuedAt)}</p>
      </header>

      <section>
        <h3>Bill to</h3>
        <p>{customerName(invoice.customer)}</p>
        {invoice.customer?.email && <p>{invoice.customer.email}</p>}
        {invoice.deliveryAddress && <p>Delivery address: {invoice.deliveryAddress}</p>}
      </section>

      <table>
        <thead>
          <tr>
            <th scope="col">Product</th>
            <th scope="col">Qty</th>
            <th scope="col">Unit price</th>
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {(invoice.items ?? []).map((item, index) => (
            <tr key={`${item.productName}-${index}`}>
              <td>
                {item.productName}
                {item.model ? ` (${item.model})` : ""}
              </td>
              <td>{item.quantity}</td>
              <td>{formatPrice(item.unitPrice)}</td>
              <td>{formatPrice(item.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="invoice-document-total">Total: {formatPrice(invoice.totalAmount)}</p>
    </article>
  );
}

// Prints the page with the invoice number as its title, which the browser offers as the PDF file name.
export function printInvoice(invoiceNumber) {
  const previousTitle = document.title;
  document.title = invoiceNumber;
  try {
    window.print();
  } finally {
    document.title = previousTitle;
  }
}

export default function InvoicePrintView({ token, orderId, onClose }) {
  const [state, setState] = useState({ status: "loading" });
  const closeButton = useRef(null);

  useEffect(() => {
    closeButton.current?.focus();
  }, []);

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    const controller = new AbortController();

    getInvoice(token, orderId, controller.signal)
      .then((invoice) => setState({ status: "ready", invoice }))
      .catch((error) => {
        if (error.name === "AbortError") return;
        if (error.status === 401) {
          if (expireAuthSession(token)) window.location.replace("/sign-in");
          return;
        }
        setState({ status: "error", message: error.message });
      });

    return () => controller.abort();
  }, [token, orderId]);

  // Rendered straight into <body>, so printing can hide the rest of the page.
  return createPortal(
    <div className="invoice-print-root">
      <div className="invoice-print-dialog" role="dialog" aria-modal="true" aria-label="Invoice">
        <div className="invoice-print-actions">
          {state.status === "ready" && (
            <button
              type="button"
              className="invoice-print-button"
              onClick={() => printInvoice(state.invoice.invoiceNumber)}
            >
              Print or save as PDF
            </button>
          )}
          <button ref={closeButton} type="button" className="invoice-print-close" onClick={onClose}>
            Close
          </button>
        </div>
        {state.status === "loading" && <p role="status">Loading invoice…</p>}
        {state.status === "error" && <p role="alert">{state.message}</p>}
        {state.status === "ready" && <InvoiceDocument invoice={state.invoice} />}
      </div>
    </div>,
    document.body,
  );
}
