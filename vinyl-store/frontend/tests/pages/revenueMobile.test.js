// The revenue page fits a phone screen; only the chart scrolls sideways (SCRUM-261).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const css = readFileSync(resolve(process.cwd(), "src/styles/managerRevenue.css"), "utf8");
const rule = (selector) => css.match(new RegExp(`${selector.replaceAll(".", "\\.")}\\s*\\{([^}]*)\\}`))[1];

test("the page column may be narrower than its widest content", () => {
  expect(rule(".manager-revenue")).toContain("grid-template-columns: minmax(0, 1fr);");
});

test("the chart scrolls inside its own box", () => {
  expect(rule(".manager-revenue-chart")).toContain("overflow-x: auto;");
});
