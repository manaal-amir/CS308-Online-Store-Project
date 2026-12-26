// The sales manager pages use the shop's colours, not their own (SCRUM-86).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (path) => readFileSync(resolve(process.cwd(), "src", path), "utf8");

// the one colour without a site variable: the green for profit and success
const PROFIT_GREEN = "#175b35";

test.each(["managerDashboard", "managerDiscounts", "managerRevenue"])(
  "%s.css has no colours of its own",
  (name) => {
    const css = read(`styles/${name}.css`);
    const hardCoded = css.match(/#[0-9a-f]{3,8}\b|:\s*white\b/gi) ?? [];

    expect(hardCoded.filter((colour) => colour !== PROFIT_GREEN)).toEqual([]);
    expect(css).toContain("var(--vinyl-");
  },
);

test("the revenue chart's gridlines and labels use the shop's colours", () => {
  const chart = read("pages/managerRevenue.jsx");

  expect(chart).not.toMatch(/(stroke|fill)="#/);
});

test("the overview banner heading is readable on the burgundy background", () => {
  const css = read("styles/managerDashboard.css");
  const heading = css.match(/\.manager-dashboard-hero h2\s*\{([^}]*)\}/)[1];

  expect(heading).toContain("color: var(--vinyl-cream);");
});
