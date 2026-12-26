// The record stays inside the sleeve's height on hover and the box around it is invisible.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const css = readFileSync(resolve(process.cwd(), "src/styles/vinylSleeve.css"), "utf8");
const rule = (selector) => {
  const start = css.indexOf(`${selector} {`);
  return css.slice(start, css.indexOf("}", start));
};

test("the record is as tall as the shrunk sleeve and centred with it", () => {
  const hoverCover = rule(":is(.catalog-record, .record-card, .product-cover):is(:hover, :focus-within) .vinyl-sleeve-cover");
  const scale = Number(hoverCover.match(/scale\(([\d.]+)\)/)[1]);
  const disc = rule(".vinyl-sleeve-disc");
  const height = Number(disc.match(/height: ([\d.]+)%/)[1]) / 100;
  const top = Number(disc.match(/top: ([\d.]+)%/)[1]) / 100;

  expect(height).toBeCloseTo(scale);
  expect(top).toBeCloseTo((1 - scale) / 2);
});

test("the box around a vinyl cover has no background or shadow", () => {
  const box = rule(":is(.record-cover, .catalog-cover, .product-cover):has(.vinyl-sleeve)");
  expect(box).toContain("background: transparent;");
  expect(box).toContain("box-shadow: none;");
});
