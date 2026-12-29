import { useEffect } from "react";
import { getAuthSession, monitorAuthSession } from "./utils/authSession.js";
import Cart from "./pages/cart.jsx";
import Home from "./pages/home.jsx";
import About from "./pages/about.jsx";
import Shop from "./pages/shop.jsx";
import Genre from "./pages/genre.jsx";
import Genres from "./pages/genres.jsx";
import Account from "./pages/account.jsx";
import ProductDetail from "./pages/productDetail.jsx";
import Orders from "./pages/orders.jsx";
import OrderDetail from "./pages/orderDetail.jsx";
import Deliveries from "./pages/deliveries.jsx";
import StaffPanel from "./pages/staffPanel.jsx";
import { getStaffLandingPath } from "./utils/staffTabs.js";
import ManageCatalogue from "./pages/manageCatalogue.jsx";
import ManagerInvoices from "./pages/managerInvoices.jsx";
import Checkout from "./pages/checkout.jsx";
import Invoice from "./pages/invoice.jsx";
import PendingComments from "./pages/pendingComments.jsx";
import ManageGenres from "./pages/manageGenres.jsx";
import ManagerReturns from "./pages/managerReturns.jsx";
import NavBar from "./components/layout/navBar.jsx";
import Footer from "./components/layout/footer.jsx";
import SupportChatLauncher from "./components/layout/supportChatLauncher.jsx";
import ManagerDashboard from "./pages/managerDashboard.jsx";
import ManagerRevenue from "./pages/managerRevenue.jsx";
import ManagerDiscounts from "./pages/managerDiscounts.jsx";
import ManagerPrices from "./pages/managerPrices.jsx";

const managerPaths = new Set([
  "/manager",
  "/manager/deliveries",
  "/manager/catalogue",
  "/manager/comments",
  "/manager/invoices",
  "/manager/returns",
  "/manager/genres",
  "/manager/prices",
  "/manager/support",
  "/manager/revenue",
  "/manager/discounts",
]);

function App() {
  useEffect(() => monitorAuthSession(() => {
    const pathname = currentPath();
    if (!managerPaths.has(pathname) && !/^\/(?:checkout|profile|wishlist|account-settings|orders(?:\/\d+)?|invoice\/\d+)$/.test(pathname)) return;

    const query = new URLSearchParams({ expired: "1", returnTo: pathname });
    window.location.replace(`/sign-in?${query}`);
  }), []);

  // "/manager/catalogue/" and "/manager/catalogue" are the same page, so drop a
  // trailing slash before matching routes (the root "/" stays as it is).
  const path = currentPath();
  return (
    <>
      {renderPage(path)}
      {!/^\/manager(?:\/|$)/.test(path) && <SupportChatLauncher />}
    </>
  );
}

function renderPage(path) {
  const genre = new URLSearchParams(window.location.search).get("genre");

  if (path === "/about" || path === "/about/") {
    return <About />;
  }

  if (path === "/genres") {
    return <Genres />;
  }

  if (path === "/shop" && genre) {
    return <Genre genre={genre} />;
  }

  if (path === "/shop") {
    return <Shop />;
  }

  const productMatch = path.match(/^\/product\/(\d+)\/?$/);
  if (productMatch) {
    return <ProductDetail id={productMatch[1]} />;
  }

  if (managerPaths.has(path)) {
    const toolPath = path === "/manager"
      ? getStaffLandingPath(getAuthSession()?.user?.role) ?? path
      : path;
    return (
      <StaffPanel path={toolPath}>
        {toolPath === "/manager" && (
          <ManagerDashboard availablePaths={[...managerPaths]} />
        )}
        {toolPath === "/manager/deliveries" && <Deliveries embedded />}
        {toolPath === "/manager/catalogue" && <ManageCatalogue />}
        {toolPath === "/manager/comments" && <PendingComments />}
        {toolPath === "/manager/invoices" && <ManagerInvoices />}
        {toolPath === "/manager/returns" && <ManagerReturns />}
        {toolPath === "/manager/genres" && <ManageGenres />}
        {toolPath === "/manager/prices" && <ManagerPrices />}
        {toolPath === "/manager/discounts" && <ManagerDiscounts />}
        {toolPath === "/manager/revenue" && <ManagerRevenue />}
      </StaffPanel>
    );
  }

  const orderMatch = path.match(/^\/orders\/(\d+)\/?$/);
  if (orderMatch) {
    return <OrderDetail id={orderMatch[1]} />;
  }

  if (path === "/orders") {
    return <Orders />;
  }

  if (path === "/cart") {
    return <Cart />;
  }

  if (path === "/checkout") {
    return <Checkout />;
  }

  const invoiceMatch = path.match(/^\/invoice\/(\d+)\/?$/);
  if (invoiceMatch) {
    return <Invoice orderId={invoiceMatch[1]} />;
  }

  if (
    path === "/sign-in" ||
    path === "/create-account" ||
    path === "/profile" ||
    path === "/wishlist" ||
    path === "/account-settings"
  ) {
    return <Account />;
  }

  if (path === "/") return <Home />;

  return (
    <div className="vinyl-site orders-site atelier-storefront">
      <NavBar />
      <main className="orders-page">
        <h1>404 – Page not found</h1>
        <p>The page you’re looking for doesn’t exist.</p>
        <a href="/">Back to home</a>
      </main>
      <Footer />
    </div>
  );
}

function currentPath() {
  return window.location.pathname.replace(/(.)\/+$/, "$1");
}

export default App;
