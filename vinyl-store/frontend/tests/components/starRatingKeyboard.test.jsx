// The star rating works with the keyboard only (SCRUM-220).
import { act, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import StarRating from "../../src/components/reviews/starRating.jsx";

const star = (n) => screen.getByRole("radio", { name: n === 1 ? "1 star" : `${n} stars` });
const press = (key) => fireEvent.keyDown(document.activeElement, { key });
const focus = (n) => act(() => star(n).focus());
const tabStops = () => screen.getAllByRole("radio").filter((button) => button.tabIndex === 0);

test("Tab stops on the group once, on the saved rating", () => {
  render(<StarRating value={3} onChange={() => {}} />);
  expect(tabStops()).toEqual([star(3)]);
});

test("with no rating yet, Tab stops on the first star", () => {
  render(<StarRating value={0} onChange={() => {}} />);
  expect(tabStops()).toEqual([star(1)]);
});

test.each([
  ["ArrowRight", 2, 3],
  ["ArrowUp", 2, 3],
  ["ArrowLeft", 2, 1],
  ["ArrowDown", 2, 1],
  ["ArrowRight", 5, 1],
  ["ArrowLeft", 1, 5],
  ["Home", 4, 1],
  ["End", 2, 5],
])("%s from star %i moves to star %i without saving", (key, from, to) => {
  const onChange = vi.fn();
  render(<StarRating value={0} onChange={onChange} />);
  focus(from);

  press(key);

  expect(star(to)).toHaveFocus();
  expect(star(to).tabIndex).toBe(0);
  expect(onChange).not.toHaveBeenCalled();
});

test("the chosen star is saved and keeps focus once saving finishes", () => {
  const onChange = vi.fn();
  const { rerender } = render(<StarRating value={0} onChange={onChange} />);
  focus(1);
  press("ArrowRight");
  press("ArrowRight");

  // Enter or Space on a focused button arrives as a click.
  fireEvent.click(document.activeElement);
  expect(onChange).toHaveBeenCalledWith(3);
  rerender(<StarRating value={0} onChange={onChange} disabled />);
  act(() => document.activeElement.blur());
  rerender(<StarRating value={3} onChange={onChange} />);

  expect(star(3)).toHaveFocus();
});
