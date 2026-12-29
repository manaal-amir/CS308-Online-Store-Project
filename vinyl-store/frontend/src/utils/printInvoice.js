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
