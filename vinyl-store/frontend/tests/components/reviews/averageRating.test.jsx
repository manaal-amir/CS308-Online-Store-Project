
import React from "react";
import { describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import AverageRating from "../../../src/components/reviews/averageRating.jsx";

describe("AverageRating", () => {
  test("shows the average rating and count", () => {
    render(
      <AverageRating averageRating={4.5} ratingCount={12} />
    );

    expect(screen.getByText(/4.5 \/ 5/)).toBeTruthy();
    expect(screen.getByText(/12 ratings/)).toBeTruthy();
  });

  test("says 1 rating, not 1 ratings, on screen and for screen readers", () => {
    const { container } = render(<AverageRating averageRating={5} ratingCount={1} />);
    const line = container.querySelector(".average-rating");

    expect(line.textContent).toContain("(1 rating)");
    expect(line.textContent).not.toContain("ratings");
    expect(line.getAttribute("aria-label")).toBe("Average rating 5.0 out of 5, from 1 rating");
  });

  test("shows no ratings when count is zero", () => {
    render(
      <AverageRating averageRating={0} ratingCount={0} />
    );

    expect(screen.getByText("No ratings yet")).toBeTruthy();
  });

  test("does not invent ratings when API fields are missing", () => {
    const { container } = render(<AverageRating />);

    expect(container.textContent).toBe("");
  });


  test("shows No ratings yet when averageRating is null and ratingCount is zero", () => {
    render(
      <AverageRating averageRating={null} ratingCount={0} />
    );

    expect(screen.getByText("No ratings yet")).toBeTruthy();
  });

  test("does not invent a rating when averageRating is null but reviews exist", () => {
    const { container } = render(
      <AverageRating averageRating={null} ratingCount={3} />
    );

    expect(container.textContent).toBe("");
  });

});
