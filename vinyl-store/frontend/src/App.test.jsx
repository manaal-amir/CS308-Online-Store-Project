import { afterEach, expect, test } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import App from "./App.jsx";

afterEach(() => {
  cleanup();
  window.history.replaceState({}, "", "/");
});

test.each(["/missing-page", "/product/abc", "/manager/missing"])(
  "%s displays a not-found page",
  (path) => {
    window.history.replaceState({}, "", path);
    render(<App />);

    expect(screen.getByRole("heading", { name: /404.*page not found/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to home" }).getAttribute("href")).toBe("/");
  },
);
