//the staff panel menu: which tabs each staff role sees, in order
export const overviewTab = { href: "/manager", label: "Overview" };
const invoicesTab = { href: "/manager/invoices", label: "Invoices" };

const pricesTab = { href: "/manager/prices", label: "Prices" };
const returnsTab = { href: "/manager/returns", label: "Returns" };
export const supportTab = { href: "/manager/support", label: "Support chats" };
const discountsTab = { href: "/manager/discounts", label: "Discounts" };
const revenueTab = { href: "/manager/revenue", label: "Revenue & Profit" };

export const staffRoles = {
  PRODUCT_MANAGER: {
    title: "Product management",
    tabs: [
      { href: "/manager/deliveries", label: "Deliveries" },
      { href: "/manager/catalogue", label: "Catalogue" },
      { href: "/manager/comments", label: "Comments" },
      invoicesTab,
      { href: "/manager/genres", label: "Genres" },
    ],
  },

  SALES_MANAGER: {
    title: "Sales management",
    tabs: [
      overviewTab,
      pricesTab,
      discountsTab,
      revenueTab,
      invoicesTab,
      returnsTab,
    ],
  },

  SUPPORT_AGENT: {
    title: "Customer support",
    tabs: [supportTab],
  },
};

//the first tab of a role is where staff land after signing in
export function getStaffLandingPath(role) {
  return Object.hasOwn(staffRoles, role) ? staffRoles[role].tabs[0]?.href : undefined;
}
