import { cleanup, render, screen } from "@testing-library/react";
import NewsLetter from "../../../src/components/home/newsLetter.jsx";

afterEach(cleanup);

test("announces the newsletter as coming soon without collecting emails", () => {
  const { container } = render(<NewsLetter />);

  expect(screen.getByText("COMING SOON")).toBeTruthy();
  expect(container.querySelector("form, input, button")).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
});

test("keeps the #newsletter anchor used by the nav and footer links", () => {
  const { container } = render(<NewsLetter />);

  expect(container.querySelector("#newsletter")).not.toBeNull();
  expect(screen.getByRole("region", { name: /good music/i })).toBeTruthy();
});
