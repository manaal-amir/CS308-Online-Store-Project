// The sign-in form comes first on phones (SCRUM-217). jsdom does no layout, so this reads
// the stylesheet itself.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const css = readFileSync(resolve(process.cwd(), "src/styles/account.css"), "utf8")
  .replace(/\r\n/g, "\n");

// The rules inside every "@media (max-width: <width>px)" block.
function phoneRules(width) {
  return css
    .split("@media ")
    .filter((block) => block.startsWith(`(max-width: ${width}px)`))
    .join("\n");
}

test("the picture panel is hidden on phones, so the form is first", () => {
  expect(phoneRules(640)).toMatch(/\.auth-story \{\s*display: none;\s*\}/);
});

test("the picture panel is still shown on larger screens", () => {
  const wide = css.split("@media ")[0];
  expect(wide).toMatch(/\.auth-story \{[^}]*display: flex;/);
});
