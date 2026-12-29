// Signing in from a record's page brings the customer back to that record.
import React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import Account from "../../src/pages/account.jsx";
import App from "../../src/App.jsx";
import { ProductDetails } from "../../src/pages/productDetail.jsx";
import { getAuthSession, monitorAuthSession } from "../../src/utils/authSession.js";

vi.mock("../../src/utils/authSession.js", async (importOriginal) => ({
  ...await importOriginal(),
  monitorAuthSession: vi.fn(),
}));

vi.mock("../../src/pages/checkout.jsx", () => ({ default: () => null }));

const authenticated = {
  token: "jwt-test-token",
  user: { id: 8, email: "member@example.com", role: "CUSTOMER" },
};

const product = {
  id: 7,
  name: "L.A. Woman",
  quantity: 8,
  price: 1650,
  imageUrl: null,
  category: { name: "Vinyl" },
  artist: { name: "The Doors" },
  genre: { name: "Rock" },
};

function response(data, ok = true, status = 200) {
  return { ok, status, json: async () => data };
}

function stubLocation(search) {
  const assign = vi.fn();
  vi.stubGlobal("location", { ...window.location, search, assign });
  return assign;
}

async function signIn() {
  fireEvent.change(await screen.findByLabelText("Email address"), {
    target: { value: "member@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse" } });
  fireEvent.click(screen.getByRole("button", { name: "Log in" }));
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.history.pushState({}, "", "/sign-in");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("after signing in", () => {
  test("returns to checkout after the session expires on a trailing-slash URL", async () => {
    window.history.replaceState({}, "", "/checkout/");
    const replace = vi.fn();
    vi.stubGlobal("location", { ...window.location, replace });
    const { unmount } = render(<App />);

    monitorAuthSession.mock.lastCall[0]();

    expect(replace).toHaveBeenCalledWith("/sign-in?expired=1&returnTo=%2Fcheckout");
    unmount();
    vi.unstubAllGlobals();
    const signInUrl = new URL(replace.mock.lastCall[0], window.location.origin);
    window.history.replaceState({}, "", signInUrl);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(authenticated)));
    const assign = stubLocation(signInUrl.search);
    render(<Account />);

    await signIn();

    await waitFor(() => expect(assign).toHaveBeenCalledWith("/checkout"));
  });

  test("a customer who came from a record's page goes back to that record", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(authenticated)));
    const assign = stubLocation("?returnTo=%2Fproduct%2F7");
    render(<Account />);

    await signIn();

    await waitFor(() => expect(assign).toHaveBeenCalledWith("/product/7"));
    expect(getAuthSession()?.token).toBe("jwt-test-token");
  });

  test.each(["/manager/comments", "/manager/invoices", "/manager/genres"])(
    "a manager whose session expired on %s goes back to that staff page",
    async (page) => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(authenticated)));
      const assign = stubLocation(`?expired=1&returnTo=${encodeURIComponent(page)}`);
      render(<Account />);

      await signIn();

      await waitFor(() => expect(assign).toHaveBeenCalledWith(page));
    },
  );

  test("a returnTo that is not an allowed page is ignored", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(authenticated)));
    const assign = stubLocation("?returnTo=https%3A%2F%2Fevil.example%2Fproduct%2F7");
    render(<Account />);

    await signIn();

    expect(await screen.findByRole("heading", { name: "Profile overview" })).toBeTruthy();
    expect(assign).not.toHaveBeenCalled();
  });

  test("without a returnTo the customer lands on the profile as before", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(authenticated)));
    const assign = stubLocation("");
    render(<Account />);

    await signIn();

    expect(await screen.findByRole("heading", { name: "Profile overview" })).toBeTruthy();
    expect(assign).not.toHaveBeenCalled();
  });
});

describe("the record page's wishlist heart for a guest", () => {
  test("sends the guest to sign in and back to this record", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => response({ items: [], itemCount: 0, total: 0 })),
    );
    vi.stubGlobal("location", { ...window.location, href: "/product/7" });
    render(<ProductDetails product={product} />);

    fireEvent.click(await screen.findByRole("button", { name: "Add L.A. Woman to wishlist" }));

    expect(window.location.href).toBe("/sign-in?returnTo=%2Fproduct%2F7");
  });
});
