// The other pages that load data can also be retried without refreshing (SCRUM-88).
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import Account, { LatestOrderPanel } from "../../src/pages/account.jsx";
import Checkout from "../../src/pages/checkout.jsx";
import Deliveries from "../../src/pages/deliveries.jsx";
import ManageGenres from "../../src/pages/manageGenres.jsx";
import ManagerDiscounts from "../../src/pages/managerDiscounts.jsx";
import ManagerPrices from "../../src/pages/managerPrices.jsx";
import ManagerReturns from "../../src/pages/managerReturns.jsx";
import ManagerRevenue from "../../src/pages/managerRevenue.jsx";
import PendingComments from "../../src/pages/pendingComments.jsx";
import ProductDetail from "../../src/pages/productDetail.jsx";
import CommentForm from "../../src/components/reviews/commentForm.jsx";
import ApprovedComments from "../../src/components/reviews/commentList.jsx";
import RatingSection from "../../src/components/reviews/ratingSection.jsx";
import { saveAuthSession } from "../../src/utils/authSession.js";
import { getProductById, getProducts } from "../../src/services/api.js";
import { getAuthenticatedCart } from "../../src/services/cartApi.js";
import { getDeliveries } from "../../src/services/deliveriesApi.js";
import { getProductOptions } from "../../src/services/manageProductsApi.js";
import { getPendingComments, reviewPendingComment } from "../../src/services/managerCommentsApi.js";
import { getManagerRevenueReport } from "../../src/services/managerRevenueApi.js";
import { getReturnRequests } from "../../src/services/returnsApi.js";
import { getApprovedComments, getMyReview } from "../../src/services/reviewsApi.js";
import { getUserProfile } from "../../src/services/userProfileApi.js";

vi.mock("../../src/services/api.js");
vi.mock("../../src/services/cartApi.js");
vi.mock("../../src/services/deliveriesApi.js");
vi.mock("../../src/services/manageProductsApi.js");
vi.mock("../../src/services/managerCommentsApi.js");
vi.mock("../../src/services/managerRevenueApi.js");
vi.mock("../../src/services/returnsApi.js");
vi.mock("../../src/services/reviewsApi.js");
vi.mock("../../src/services/userProfileApi.js");
vi.mock("../../src/components/layout/navBar.jsx", () => ({ default: () => null }));
vi.mock("../../src/components/layout/footer.jsx", () => ({ default: () => null }));

const signIn = (role) => saveAuthSession({ token: "t", user: { id: 1, role } });

// fails the first time, then stays loading
function failOnce(request) {
  request.mockRejectedValueOnce(new Error("Server unavailable"));
  request.mockReturnValue(new Promise(() => {}));
}

beforeEach(() => {
  getAuthenticatedCart.mockResolvedValue({ items: [], total: 0 });
  getUserProfile.mockResolvedValue({ homeAddress: "" });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  vi.resetAllMocks();
});

test.each([
  ["product page", "CUSTOMER", () => <ProductDetail id={3} />, getProductById],
  ["delivery list", "PRODUCT_MANAGER", () => <Deliveries />, getDeliveries],
  ["comment queue", "PRODUCT_MANAGER", () => <PendingComments />, getPendingComments],
  ["genres page", "PRODUCT_MANAGER", () => <ManageGenres />, getProductOptions],
  ["prices page", "SALES_MANAGER", () => <ManagerPrices />, getProducts],
  ["discounts page", "SALES_MANAGER", () => <ManagerDiscounts />, getProducts],
  ["revenue page", "SALES_MANAGER", () => <ManagerRevenue />, getManagerRevenueReport],
  ["returns queue", "SALES_MANAGER", () => <ManagerReturns />, getReturnRequests],
  ["checkout cart", "CUSTOMER", () => <Checkout />, getAuthenticatedCart],
  ["product comments", "CUSTOMER", () => <ApprovedComments productId={3} />, getApprovedComments],
  ["rating box", "CUSTOMER", () => <RatingSection productId={3} />, getMyReview],
  ["comment box", "CUSTOMER", () => <CommentForm productId={3} />, getMyReview],
])("the %s loads again when Retry is pressed", async (_, role, page, request) => {
  signIn(role);
  failOnce(request);
  render(page());

  fireEvent.click(await screen.findByRole("button", { name: "Retry" }));

  expect(request).toHaveBeenCalledTimes(2);
  expect(screen.queryByText(/Server unavailable/)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
});

test.each(["/account", "/account-settings"])("the profile on %s can be loaded again", async (path) => {
  window.history.pushState({}, "", path);
  signIn("SALES_MANAGER");
  failOnce(getUserProfile);
  render(<Account />);

  fireEvent.click(await screen.findByRole("button", { name: "Retry" }));

  expect(getUserProfile).toHaveBeenCalledTimes(2);
  window.history.pushState({}, "", "/");
});

test("the latest order panel offers Retry when orders fail", () => {
  const retry = vi.fn();
  render(<LatestOrderPanel summary={{ status: "error", orders: [], retry }} />);

  fireEvent.click(screen.getByRole("button", { name: "Retry" }));

  expect(retry).toHaveBeenCalledTimes(1);
});

test("a failed comment decision keeps the list and offers no Retry", async () => {
  signIn("PRODUCT_MANAGER");
  getPendingComments.mockResolvedValue([{ id: 7, productName: "Blue", content: "Nice" }]);
  reviewPendingComment.mockRejectedValue(new Error("Could not save"));
  render(<PendingComments />);

  fireEvent.click(await screen.findByRole("button", { name: "Approve" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Could not save");
  expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
});
