// A failed load can be tried again without refreshing the page (SCRUM-223).
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import Orders from "../../src/pages/orders.jsx";
import OrderDetail from "../../src/pages/orderDetail.jsx";
import Invoice from "../../src/pages/invoice.jsx";
import ManagerInvoices from "../../src/pages/managerInvoices.jsx";
import { saveAuthSession } from "../../src/utils/authSession.js";
import { getOrder, getOrders } from "../../src/services/ordersApi.js";
import { getInvoice, getInvoices } from "../../src/services/invoicesApi.js";

vi.mock("../../src/services/ordersApi.js");
vi.mock("../../src/services/invoicesApi.js");
vi.mock("../../src/components/layout/navBar.jsx", () => ({ default: () => null }));
vi.mock("../../src/hooks/useOrderReturns.js", () => ({ default: () => ({}) }));

const signIn = (role) => saveAuthSession({ token: "t", user: { id: 1, role } });

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  vi.resetAllMocks();
});

test.each([
  ["My orders", "CUSTOMER", () => <Orders />, getOrders],
  ["An order", "CUSTOMER", () => <OrderDetail id={4} orderId={4} />, getOrder],
  ["An invoice", "CUSTOMER", () => <Invoice orderId={4} />, getInvoice],
  ["The staff invoices", "SALES_MANAGER", () => <ManagerInvoices />, getInvoices],
])("%s page loads again when Retry is pressed", async (_, role, page, request) => {
  signIn(role);
  getOrder.mockResolvedValue({ id: 4, items: [] });
  request.mockRejectedValueOnce(new Error("Server unavailable"));
  request.mockReturnValue(new Promise(() => {}));
  render(page());

  fireEvent.click(await screen.findByRole("button", { name: "Retry" }));

  expect(request).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("status")).toHaveTextContent(/Loading/);
  expect(screen.queryByText("Server unavailable")).not.toBeInTheDocument();
});
