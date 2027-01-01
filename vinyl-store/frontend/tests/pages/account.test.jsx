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
  function submitRegistration(changes = {}) {
    window.history.pushState({}, "", "/create-account");
    render(<Account />);
    const values = {
      "First name": "Nora",
      "Last name": "Yilmaz",
      "Tax ID": "12345678901",
      "Home address": "Test Street",
      "Email address": "nora@example.com",
      Password: "correct horse battery 9",
      "Confirm password": "correct horse battery 9",
      ...changes,
    };
    for (const [label, value] of Object.entries(values)) {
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

  //SCRUM-279: the form shows the same rules as the backend before anything is sent
  test.each([
    [{ Password: "          ", "Confirm password": "          " }, "Password can not start or end with a space."],
    [{ Password: " horse battery 9", "Confirm password": " horse battery 9" }, "Password can not start or end with a space."],
    [{ Password: "horsebattery", "Confirm password": "horsebattery" }, "Password must have at least one letter and one number."],
    [{ "First name": "Nora1" }, "First name can only contain letters, spaces, apostrophes and hyphens."],
    [{ "Last name": "<b>Yilmaz</b>" }, "Last name can only contain letters, spaces, apostrophes and hyphens."],
    [{ "Tax ID": "1" }, "Tax ID must be 10 or 11 digits."],
    [{ "Tax ID": "12345abcde" }, "Tax ID must be 10 or 11 digits."],
    [{ "Home address": "Street" }, "Home address must be at least 10 characters."],
  ])("refuses %o with a clear message", async (changes, message) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    submitRegistration(changes);

    expect(await screen.findByText(message)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("accepts turkish names", async () => {
    const fetchMock = vi.fn(async () => response({ id: 9 }, true, 201));
    vi.stubGlobal("fetch", fetchMock);
    submitRegistration({ "First name": "Çağla", "Last name": "Öztürk-Şahin" });

    await screen.findByRole("button", { name: "Log in" });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ name: "Çağla", lastname: "Öztürk-Şahin" });
  });

  test("limits the tax id field to 11 digits and a number keyboard", () => {
    window.history.pushState({}, "", "/create-account");
    render(<Account />);
    const taxId = screen.getByLabelText("Tax ID");
    expect(taxId.maxLength).toBe(11);
    expect(taxId.inputMode).toBe("numeric");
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
  const savedItem = {
    productId: 17,
    name: "Test Record",
    model: "Vinyl",
    artist: "Test Artist",
    price: 1234.5,
    imageUrl: null,
    stock: 5,
    addedAt: "2026-11-27T10:00:00.000Z",
  };

  function mockWishlistApi({
    items = [savedItem],
    loadError = null,
    removeError = null,
  } = {}) {
    const fetchMock = vi.fn(async (url, options = {}) => {
      const method = options.method || "GET";

      if (url === "/api/cart" && method === "GET") {
        return response({
          items: [],
          itemCount: 0,
          total: 0,
        });
      }

      if (url === "/api/wishlist" && method === "GET") {
        if (loadError) {
          return response(
            { error: loadError },
            false,
            503
          );
        }

        return response({ items });
      }

      if (
        url === "/api/wishlist/17" &&
        method === "DELETE"
      ) {
        if (removeError) {
          return response(
            { error: removeError },
            false,
            503
          );
        }

        return response({
          productId: 17,
          removed: true,
        });
      }

      throw new Error(
        `Unexpected request: ${method} ${url}`
      );
    });

    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  function openWishlist() {
    saveAuthSession(authenticated, true);
    window.history.pushState({}, "", "/wishlist");
    return render(<Account />);
  }

  test("loads saved records from the wishlist API", async () => {
    const fetchMock = mockWishlistApi();

    openWishlist();

    expect(
      await screen.findByRole("heading", {
        name: "Test Record",
      })
    ).toBeTruthy();

    expect(screen.getByText("Test Artist")).toBeTruthy();

    expect(
      screen.getByText(formatPrice(savedItem.price))
    ).toBeTruthy();

    expect(
      screen
        .getByRole("link", { name: "View Product" })
        .getAttribute("href")
    ).toBe("/product/17");

    expect(
      document.querySelector(".record-artwork")
    ).toBeTruthy();

    expect(
      fetchMock.mock.calls.some(
        ([url, options]) =>
          url === "/api/wishlist" &&
          options?.headers?.Authorization ===
          "Bearer jwt-test-token"
      )
    ).toBe(true);
  });

  test("shows the empty wishlist when the API returns no items", async () => {
    mockWishlistApi({ items: [] });

    openWishlist();

    expect(
      await screen.findByRole("heading", {
        name: "Your wishlist is waiting.",
      })
    ).toBeTruthy();
  });

  test("shows an error when loading the wishlist fails", async () => {
    mockWishlistApi({
      loadError: "Wishlist unavailable",
    });

    openWishlist();

    expect(
      (await screen.findByRole("alert")).textContent
    ).toContain(
      "Wishlist request failed: Wishlist unavailable"
    );

    expect(
      screen.queryByRole("heading", {
        name: "Test Record",
      })
    ).toBeNull();

    expect(
      screen.queryByRole("heading", {
        name: "Your wishlist is waiting.",
      })
    ).toBeNull();
    expect(screen.queryByText(/select the heart/i)).toBeNull();

    mockWishlistApi();
    fireEvent.click(screen.getByRole("button", { name: "Retry wishlist" }));
    expect(await screen.findByRole("heading", { name: "Test Record" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("removes a saved record through the API", async () => {
    const fetchMock = mockWishlistApi();

    openWishlist();

    const removeButton = await screen.findByRole(
      "button",
      { name: "Remove Test Record from wishlist" }
    );

    fireEvent.click(removeButton);

    expect(
      await screen.findByRole("heading", {
        name: "Your wishlist is waiting.",
      })
    ).toBeTruthy();

    expect(
      screen.queryByRole("heading", {
        name: "Test Record",
      })
    ).toBeNull();

    expect(
      fetchMock.mock.calls.some(
        ([url, options]) =>
          url === "/api/wishlist/17" &&
          options?.method === "DELETE" &&
          options?.headers?.Authorization ===
          "Bearer jwt-test-token"
      )
    ).toBe(true);
  });

  test("keeps the record when removal fails", async () => {
    const fetchMock = mockWishlistApi({
      removeError: "Removal failed",
    });

    openWishlist();

    const removeButton = await screen.findByRole(
      "button",
      { name: "Remove Test Record from wishlist" }
    );

    fireEvent.click(removeButton);

    expect(
      (await screen.findByRole("alert")).textContent
    ).toContain("Removal failed");

    expect(
      screen.getByRole("heading", {
        name: "Test Record",
      })
    ).toBeTruthy();

    expect(
      fetchMock.mock.calls.some(
        ([url, options]) =>
          url === "/api/wishlist/17" &&
          options?.method === "DELETE"
      )
    ).toBe(true);

    await waitFor(() => {
      expect(removeButton.disabled).toBe(false);
    });
  });


  test("links the cover and title to the product independently of removal", async () => {
    mockWishlistApi({ items: [{ ...savedItem, imageUrl: "/cover.jpg" }] });
    openWishlist();

    const cover = await screen.findByRole("link", { name: "View Test Record" });
    expect(within(cover).getByRole("img", { name: "Test Record cover" })).toBeTruthy();
    for (const link of [
      cover,
      screen.getByRole("link", { name: "Test Record" }),
      screen.getByRole("link", { name: "View Product" }),
    ]) {
      expect(link.getAttribute("href")).toBe("/product/17");
    }
    const remove = screen.getByRole("button", { name: "Remove Test Record from wishlist" });
    expect(remove.closest("a")).toBeNull();
  });

  test("displays product artwork provided by the wishlist API", async () => {
    mockWishlistApi({
      items: [
        {
          ...savedItem,
          imageUrl: "/product-images/test-record.png",
        },
      ],
    });

    openWishlist();

    const image = await screen.findByRole("img", {
      name: "Test Record cover",
    });

    expect(image.getAttribute("src")).toBe(
      "/product-images/test-record.png"
    );
  });


  test("sorts wishlist records by date, artist, and price", async () => {
    mockWishlistApi({
      items: [
        {
          ...savedItem,
          productId: 17,
          name: "Older Record",
          artist: "Z Artist",
          price: 200,
          addedAt: "2026-11-20T10:00:00.000Z",
        },
        {
          ...savedItem,
          productId: 18,
          name: "Newer Record",
          artist: "A Artist",
          price: 500,
          addedAt: "2026-11-27T10:00:00.000Z",
        },
      ],
    });

    openWishlist();

    await screen.findByRole("heading", {
      name: "Newer Record",
    });

    const titles = () =>
      Array.from(
        document.querySelectorAll(".wishlist-card h2")
      ).map((element) => element.textContent);

    expect(titles()).toEqual([
      "Newer Record",
      "Older Record",
    ]);

    const sortSelect = screen.getByLabelText("Sort by");

    fireEvent.change(sortSelect, {
      target: { value: "artist" },
    });

    expect(titles()).toEqual([
      "Newer Record",
      "Older Record",
    ]);

    fireEvent.change(sortSelect, {
      target: { value: "price" },
    });

    expect(titles()).toEqual([
      "Older Record",
      "Newer Record",
    ]);
  });

  test("profile overview displays the backend wishlist count", async () => {
    saveAuthSession(authenticated, true);

    const fetchMock = vi.fn(async (url) => {
      if (url === "/api/wishlist") {
        return response({
          items: [savedItem],
        });
      }

      if (url === "/api/users/me") {
        return response({
          ...authenticated.user,
          name: "Test",
          lastname: "Member",
          id: 891,
          taxId: "1234567890",
          homeAddress: "Test Street",
        });
      }

      if (url === "/api/orders") {
        return response({ orders: [] });
      }

      if (url === "/api/cart") {
        return response({
          items: [],
          itemCount: 0,
          total: 0,
        });
      }

      throw new Error(`Unexpected request: ${url}`);
    });

    vi.stubGlobal("fetch", fetchMock);

    window.history.pushState({}, "", "/profile");

    render(<Account />);

    await waitFor(() => {
      expect(screen.getByText("Customer ID").nextElementSibling.textContent).toBe("891");
      expect(screen.getByText("Tax ID").nextElementSibling.textContent).toBe("1234567890");
      const wishlistStat = screen
        .getByText("Records saved for later")
        .closest(".account-stat-card");

      expect(
        within(wishlistStat).getByText("1")
      ).toBeTruthy();
    });

    expect(
      fetchMock.mock.calls.some(
        ([url]) => url === "/api/wishlist"
      )
    ).toBe(true);
  });
});


describe("SCRUM-278 account settings removal", () => {
  const profile = {
    ...authenticated.user,
    name: "Nora",
    lastname: "Yilmaz",
    homeAddress: "Test Street",
  };

  test("redirects old account-settings bookmarks to the working profile overview", async () => {
    saveAuthSession(authenticated);
    const fetchMock = vi.fn(async () => response(profile));
    vi.stubGlobal("fetch", fetchMock);
    window.history.pushState({}, "", "/account-settings");

    render(<Account />);

    expect(window.location.pathname).toBe("/profile");
    expect(await screen.findByText("Nora")).toBeTruthy();
    expect(screen.getByText("Test Street")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Profile overview" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Account Settings" })).toBeNull();
    expect(screen.queryByText("View settings →")).toBeNull();
    expect(fetchMock.mock.calls.some(([url]) => url === "/api/users/me")).toBe(true);
  });

  test("redirects signed-out visitors to profile without showing removed settings", () => {
    window.history.pushState({}, "", "/account-settings");
    render(<Account />);

    expect(window.location.pathname).toBe("/profile");
    expect(screen.getByRole("heading", { name: "Please sign in" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Account Settings" })).toBeNull();
  });

  test("keeps profile errors and Retry available after redirect", async () => {
    saveAuthSession(authenticated);
    vi.stubGlobal("fetch", vi.fn(async () => response({ error: "Profile unavailable" }, false, 503)));
    window.history.pushState({}, "", "/account-settings");
    render(<Account />);

    expect(window.location.pathname).toBe("/profile");
    expect(await screen.findByText("Could not load your profile: Profile unavailable")).toBeTruthy();
    const profilePanel = screen.getByRole("heading", { name: "Account information" }).closest("section");
    expect(within(profilePanel).getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  test.each(["PRODUCT_MANAGER", "SALES_MANAGER", "SUPPORT_AGENT"])(
    "hides account settings and help box for %s while retaining the profile and staff panel",
    async (role) => {
      const staff = { ...profile, role };
      saveAuthSession({ ...authenticated, user: staff });
      vi.stubGlobal("fetch", vi.fn(async () => response(staff)));
      window.history.pushState({}, "", "/profile");
      render(<Account />);

      const nav = within(screen.getByRole("navigation", { name: "Account navigation" }));
      expect(nav.getByRole("link", { name: "Staff panel" })).toBeTruthy();
      expect(nav.queryByRole("link", { name: "Account Settings" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Contact our team →" })).toBeNull();
      expect(screen.queryByText("Need a hand?")).toBeNull();
      expect(await screen.findByText("Nora")).toBeTruthy();
    },
  );

  test("customer contact button opens the existing support chat event", () => {
    saveAuthSession(authenticated);
    vi.stubGlobal("fetch", vi.fn(async () => response(profile)));
    window.history.pushState({}, "", "/profile");
    const handler = vi.fn();
    window.addEventListener("support-chat:open", handler);

    try {
      render(<Account />);
      const contact = screen.getByRole("button", { name: "Contact our team →" });
      expect(screen.queryByRole("link", { name: "Account Settings" })).toBeNull();
      expect(screen.queryByRole("link", { name: /Contact our team/ })).toBeNull();
      fireEvent.click(contact);
      expect(handler).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener("support-chat:open", handler);
    }
  });
});
