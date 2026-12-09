// Guards readable text sizes and contrast (SCRUM-187) by reading the stylesheets.
// Body text, card titles, prices and the navbar: at least 14px. Small labels: at least 12px.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

const stylesDir = path.resolve(process.cwd(), "src/styles");
const read = (file) => readFileSync(path.join(stylesDir, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const stylesheets = readdirSync(stylesDir).filter((file) => file.endsWith(".css"));

// Every rule as { selectors, body }. Rules inside media queries are included.
function rules(file) {
  return [...read(file).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selectors: selector.split(",").map((item) => item.trim().replace(/\s+/g, " ")),
    body,
  }));
}

// The smallest size a font or font-size declaration can render at, in px (clamp uses its minimum).
function pixelSizes(body) {
  return [...body.matchAll(/(?<![\w-])font(?:-size)?\s*:\s*([^;]+)/g)]
    .map(([, value]) => value.match(/(?<![\d.])(\d+(?:\.\d+)?)px/))
    .filter(Boolean)
    .map((match) => Number(match[1]));
}

// The size the last matching rule sets, which is the one the browser uses at desktop width.
function sizeOf(file, selector) {
  const sizes = rules(file)
    .filter((rule) => rule.selectors.includes(selector))
    .flatMap((rule) => pixelSizes(rule.body));
  return sizes.at(-1);
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(first, second) {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

const colour = (name) => read("variable.css").match(new RegExp(`--vinyl-${name}:\\s*(#[0-9A-Fa-f]{6})`))[1];

describe("text sizes", () => {
  test.each(stylesheets)("%s has no text smaller than 12px", (file) => {
    const tooSmall = rules(file)
      .filter((rule) => pixelSizes(rule.body).some((size) => size < 12))
      .map((rule) => rule.selectors.join(", "));

    expect(tooSmall).toEqual([]);
  });

  test.each([
    ["navbar links", "home.css", ".vinyl-nav nav"],
    ["navbar search", "home.css", ".nav-search-form input"],
    ["card titles", "catalog.css", ".catalog-record-info h2"],
    ["card text and prices", "catalog.css", ".catalog-record-info span"],
    ["shop filters", "catalog.css", ".genre-filter-list label"],
    ["wishlist prices", "account.css", ".wishlist-record-info strong"],
    ["order totals", "account.css", ".order-total"],
    ["sign-in and settings inputs", "account.css", '.auth-form-panel input:not([type="checkbox"])'],
    ["account sidebar links", "account.css", ".account-sidebar nav a"],
    ["product details", "product.css", ".product-specs > div"],
  ])("%s are at least 14px", (_label, file, selector) => {
    expect(sizeOf(file, selector)).toBeGreaterThanOrEqual(14);
  });
});

describe("text contrast", () => {
  // 4.5 to 1 is the WCAG AA minimum for normal-size text.
  test.each(["background", "surface", "cream"])("muted and burgundy text is readable on %s", (backdrop) => {
    expect(contrast(colour("muted"), colour(backdrop))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colour("burgundy"), colour(backdrop))).toBeGreaterThanOrEqual(4.5);
  });

  test("the card genre label does not use the low-contrast accent colour", () => {
    const genre = rules("home.css").find((rule) => rule.selectors.includes(".record-genre"));

    expect(genre.body).not.toContain("--vinyl-accent");
  });
});
