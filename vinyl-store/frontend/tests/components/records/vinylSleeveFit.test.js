// The record stays inside the sleeve's height on hover and the box around it is invisible.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const css = readFileSync(resolve(process.cwd(), "src/styles/vinylSleeve.css"), "utf8");
const rule = (selector) => {
  const start = css.indexOf(`${selector} {`);
  return css.slice(start, css.indexOf("}", start));
};

test("the record is no taller than the shrunk sleeve and centred with it", () => {
  const hoverCover = rule(":is(.catalog-record, .record-card, .product-cover):is(:hover, :focus-within) .vinyl-sleeve-cover");
  const scale = Number(hoverCover.match(/scale\(([\d.]+)\)/)[1]);
  const disc = rule(".vinyl-sleeve-disc");
  const height = Number(disc.match(/height: ([\d.]+)%/)[1]) / 100;
  const top = Number(disc.match(/top: ([\d.]+)%/)[1]) / 100;

  expect(height).toBeLessThanOrEqual(scale);
  expect(top).toBeCloseTo((1 - height) / 2);
});

test("the box around a vinyl cover has no background, shadow or clipping", () => {
  const box = rule(":is(.record-cover, .catalog-cover, .product-cover):has(.vinyl-sleeve)");
  expect(box).toContain("background: transparent;");
  expect(box).toContain("box-shadow: none;");
  //nothing clips the sleeve's own shadow
  expect(box).toContain("overflow: visible;");
});

test("on hover exactly half the record shows, with its centre at the sleeve's edge", () => {
  const hoverCover = rule(":is(.catalog-record, .record-card, .product-cover):is(:hover, :focus-within) .vinyl-sleeve-cover");
  const scale = Number(hoverCover.match(/scale\(([\d.]+)\)/)[1]);
  const disc = rule(".vinyl-sleeve-disc");
  const hoverDisc = rule(":is(.catalog-record, .record-card, .product-cover):is(:hover, :focus-within) .vinyl-sleeve-disc");

  expect(Number(disc.match(/left: ([\d.]+)%/)[1]) / 100).toBeCloseTo(scale);
  expect(hoverDisc).toContain("translateX(-50%)");
});
