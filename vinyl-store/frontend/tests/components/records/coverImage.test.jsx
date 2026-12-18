import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import CoverImage from "../../../src/components/records/coverImage.jsx";

test("shows the vinyl placeholder on error and tries a replacement cover URL", () => {
  const cover = (src) => <CoverImage src={src} alt="Album cover">Vinyl placeholder</CoverImage>;
  const { rerender } = render(cover("/broken.jpg"));

  fireEvent.error(screen.getByRole("img", { name: "Album cover" }));
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.getByText("Vinyl placeholder")).toBeTruthy();

  rerender(cover("/replacement.jpg"));
  expect(screen.getByRole("img").getAttribute("src")).toBe("/replacement.jpg");

  rerender(cover(null));
  expect(screen.getByText("Vinyl placeholder")).toBeTruthy();
});
