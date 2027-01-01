import { useState } from "react";
import { getInvoicePdf } from "../../services/invoicesApi.js";

export default function InvoiceDownload({ token, orderId }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setBusy(true);
    setError("");
    try {
      const pdf = await getInvoicePdf(token, orderId);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(pdf);
      link.download = `invoice-${orderId}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="invoice-download">
      <button type="button" onClick={download} disabled={busy}
        aria-label={`Download invoice PDF for order ${orderId}`}>
        {busy ? "Preparing PDF…" : "Download invoice PDF"}
      </button>
      {error && <span role="alert">{error}</span>}
    </div>
  );
}
