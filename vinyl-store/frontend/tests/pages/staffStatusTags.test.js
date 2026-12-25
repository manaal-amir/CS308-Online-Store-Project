// Staff status labels are flat tags, not outlined like buttons (SCRUM-197). jsdom does not
// apply stylesheets, so this reads the rules themselves.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (file) => readFileSync(resolve(process.cwd(), "src", file), "utf8");
const css = read("styles/orders.css");

function ruleFor(selector) {
  const escaped = selector.replace(/\./g, "\\.");
  return css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
}

test("the status on the deliveries page has no border and its own background", () => {
  const rule = ruleFor(".delivery-status-cell .order-status");
  expect(rule).toMatch(/border: 0;/);
  expect(rule).toMatch(/background: var\(--vinyl-cream\);/);
});

test("the deliveries page still wraps its status in the cell the rule targets", () => {
  expect(read("pages/deliveries.jsx")).toMatch(/className="delivery-status-cell"/);
});

test("customer status labels keep their own style", () => {
  expect(ruleFor(".order-status")).toMatch(/border: 1px solid currentColor;/);
});
