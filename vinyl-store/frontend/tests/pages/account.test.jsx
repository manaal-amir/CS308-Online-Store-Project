import React from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import Account from "../../src/pages/account.jsx";
import { addToGuestCart, getGuestCart, resetGuestCartForTests } from "../../src/utils/guestCart.js";
import { getAuthSession, saveAuthSession } from "../../src/utils/authSession.js";
import { toggleLocalWishlist } from "../../src/utils/localWishlist.js";
import { formatPrice } from "../../src/utils/productFormat.js";

const authenticated = {
  token: "jwt-test-token",
  user: { id: 8, email: "member@example.com", role: "CUSTOMER" },
};

function response(data, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => data,
  };
}

function openSignIn() {
  window.history.pushState({}, "", "/sign-in");
  return render(<Account />);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
  resetGuestCartForTests();
  window.history.pushState({}, "", "/");
});

describe("account registration", () => {
  function submitRegistration() {
    window.history.pushState({}, "", "/create-account");
    render(<Account />);
    for (const [label, value] of Object.entries({
      "First name": "Nora",
      "Last name": "Yilmaz",
      "Tax ID": "12345678901",
      "Home address": "Test Street",
      "Email address": "nora@example.com",
      Password: "correct horse battery",
      "Confirm password": "correct horse battery",
    })) {
      fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
    }
    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));
  }

  test("takes the new customer to sign-in and displays a confirmation", async () => {
    const fetchMock = vi.fn(async () => response({ id: 8 }, true, 201));
    vi.stubGlobal("fetch", fetchMock);
    submitRegistration();

    await screen.findByRole("button", { name: "Log in" });
    expect(window.location.pathname).toBe("/sign-in");
    expect(screen.getByText("Account created successfully! You can now sign in.")).toBeTruthy();
    expect(screen.getByLabelText("Password", { exact: true }).value).toBe("");
    expect(getAuthSession()).toBeNull();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["/api/auth/register"]);
  });

  test("keeps the customer on signup if registration fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => response({ error: "Email already registered" }, false, 409)));
    submitRegistration();

    await screen.findByText("Email already registered");
    expect(window.location.pathname).toBe("/create-account");
    expect(screen.getByRole("button", { name: "Create Account" })).toBeTruthy();
  });
});

describe("account sign-in", () => {
  test("authenticates through the API, stores the session, and opens the profile", async () => {
    const fetchMock = vi.fn((url) =>
      Promise.resolve(response(url === "/api/orders" ? [] : authenticated)),
    );
    vi.stubGlobal("fetch", fetchMock);
    openSignIn();

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "  member@example.com " },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "correct horse battery" },
    });
    fireEvent.click(screen.getByLabelText("Remember me"));
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    await screen.findByRole("heading", { name: "Profile overview" });
    expect(
      fetchMock.mock.calls.filter(([url]) => url === "/api/auth/login"),
    ).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "member@example.com",
        password: "correct horse battery",
      }),
    });
    expect(getAuthSession()).toEqual(authenticated);
    expect(localStorage.getItem("vinyl-store-auth-session")).toBeTruthy();
    expect(sessionStorage.getItem("vinyl-store-auth-session")).toBeNull();
    expect(screen.getAllByText("member@example.com").length).toBeGreaterThan(0);
    expect(window.location.pathname).toBe("/profile");
  });

  test("keeps a failed login on the form and does not create a session", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      response({ error: "Invalid credentials" }, false, 401),
    ));
    openSignIn();

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "member@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "wrong-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByText("Invalid credentials")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Log in" })).toBeTruthy();
    expect(getAuthSession()).toBeNull();
  });

  test("merges the guest cart with the authenticated user account", async () => {
    addToGuestCart(3, 2, 5);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(authenticated))
      .mockResolvedValueOnce(response({ adjustments: [] }));
    vi.stubGlobal("fetch", fetchMock);
    openSignIn();

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "member@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "correct-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls[1]).toEqual([
      "/api/cart/merge",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer jwt-test-token",
        },
        body: JSON.stringify({ items: [{ productId: 3, quantity: 2 }] }),
      },
    ]);
    expect(getGuestCart()).toEqual([]);
  });

  test("logout clears the stored authentication session", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(authenticated)));
    openSignIn();

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "member@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "correct-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    await screen.findByRole("heading", { name: "Profile overview" });

    fireEvent.click(screen.getByRole("link", { name: /Log Out/ }));

    expect(await screen.findByRole("button", { name: "Log in" })).toBeTruthy();
    expect(getAuthSession()).toBeNull();
    expect(window.location.pathname).toBe("/sign-in");
  });
});

test("a product manager sees staff tools and personal details without customer navigation or summaries", async () => {
  const user = { ...authenticated.user, role: "PRODUCT_MANAGER" };
  saveAuthSession({ ...authenticated, user });
  const fetchMock = vi.fn(async () => response({ ...user, name: "Nora", lastname: "Yilmaz" }));
  vi.stubGlobal("fetch", fetchMock);
  window.history.pushState({}, "", "/profile");

  render(<Account />);

  const navigation = within(screen.getByRole("navigation", { name: "Account navigation" }));
  expect(navigation.getByRole("link", { name: "Staff panel" })).toBeTruthy();
  expect(navigation.queryByRole("link", { name: "My Orders" })).toBeNull();
  expect(navigation.queryByRole("link", { name: "Wishlist" })).toBeNull();
  expect(screen.queryByText("Total orders")).toBeNull();
  expect(screen.queryByText("Records saved for later")).toBeNull();
  expect(await screen.findByText("Nora")).toBeTruthy();
  expect(fetchMock.mock.calls.some(([url]) => url === "/api/orders")).toBe(false);
});

describe("account wishlist", () => {
  const savedProduct = {
    id: 17,
    name: "Test Record",
    artist: { name: "Test Artist" },
    price: 1234.5,
    imageUrl: null,
  };

  test("loads matching product data and current price from a products object response", async () => {
    saveAuthSession(authenticated, true);
    toggleLocalWishlist(savedProduct.id);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      response({ products: [savedProduct] }),
    ));
    window.history.pushState({}, "", "/wishlist");

    render(<Account />);

    expect(await screen.findByRole("heading", { name: "Test Record" })).toBeTruthy();
    expect(screen.getByText("Test Artist")).toBeTruthy();
    expect(screen.getByText(formatPrice(savedProduct.price))).toBeTruthy();
    expect(screen.getByRole("link", { name: "View Product" }).getAttribute("href"))
      .toBe("/product/17");
    expect(document.querySelector(".record-artwork")).toBeTruthy();
  });

  test("shows the empty wishlist for a signed-in user with no saved products", async () => {
    saveAuthSession(authenticated, true);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({ products: [] })));
    window.history.pushState({}, "", "/wishlist");

    render(<Account />);

    expect(await screen.findByRole("heading", { name: "Your wishlist is waiting." }))
      .toBeTruthy();
  });

  test("reports product API failures instead of showing invented wishlist data", async () => {
    saveAuthSession(authenticated, true);
    toggleLocalWishlist(savedProduct.id);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Catalog unavailable")));
    window.history.pushState({}, "", "/wishlist");

    render(<Account />);

    expect((await screen.findByRole("alert")).textContent)
      .toContain("Could not load your wishlist: Catalog unavailable");
  });
});

describe("account settings profile data", () => {
  test("loads the actual profile when the login session contains only basic identity", async () => {
    saveAuthSession(authenticated);
    const profile = {
      ...authenticated.user,
      name: "Nora",
      lastname: "Yilmaz",
      homeAddress: "Test Street",
    };
    const fetchMock = vi.fn(async () => response(profile));
    vi.stubGlobal("fetch", fetchMock);

    window.history.pushState({}, "", "/account-settings");
    render(<Account />);

    expect(screen.getByText("Loading your profile...")).toBeTruthy();
    expect(screen.queryByLabelText("First name")).toBeNull();
    expect((await screen.findByLabelText("First name")).value).toBe("Nora");
    expect(screen.getByLabelText("Last name").value).toBe("Yilmaz");
    expect(screen.getByLabelText("Email address").value).toBe("member@example.com");
    expect(screen.getByLabelText("Home address").value).toBe("Test Street");

    expect(fetchMock).toHaveBeenCalledWith("/api/users/me", expect.objectContaining({
      headers: { Authorization: "Bearer jwt-test-token" },
    }));
  });

  test("shows a profile error without displaying placeholder details", async () => {
    saveAuthSession(authenticated);
    vi.stubGlobal("fetch", vi.fn(async () => response({ error: "Profile unavailable" }, false, 503)));
    window.history.pushState({}, "", "/account-settings");

    render(<Account />);

    expect((await screen.findByRole("alert")).textContent).toContain("Profile unavailable");
    expect(screen.queryByLabelText("First name")).toBeNull();
  });

  test("does not show account settings when signed out", () => {
    window.history.pushState({}, "", "/account-settings");
    render(<Account />);

    expect(
      screen.getByRole("heading", { name: "Please sign in" })
    ).toBeTruthy();

    expect(screen.queryByLabelText("First name")).toBeNull();
    expect(screen.queryByLabelText("Email address")).toBeNull();
  });
});
