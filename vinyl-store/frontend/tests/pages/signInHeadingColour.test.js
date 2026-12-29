// Headings on dark pictures must beat the theme's plum heading colour (SCRUM-282).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (file) => readFileSync(resolve(process.cwd(), "src", file), "utf8");

const rule = read("styles/atelier.css").match(
  /\.vinyl-site\.atelier-storefront \.auth-story h1 \{([^}]*)\}/,
)?.[1];

test("the sign-in picture heading is cream, more specifically than the theme's headings", () => {
  expect(rule).toMatch(/(^|[\s;])color: var\(--vinyl-cream\);/);
});

test("it has a soft shadow to stay readable over the lighter parts of the photo", () => {
  expect(rule).toMatch(/text-shadow:/);
});

test("the page still uses the classes the rule targets", () => {
  const page = read("pages/account.jsx");

  expect(page).toContain("atelier-storefront");
  expect(page).toMatch(/className="auth-story"[\s\S]*?<h1>/);
});
