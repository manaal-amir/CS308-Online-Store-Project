// A guest who is sent to sign in from checkout is told why, can sign up on the way,
// and still lands back on checkout afterwards.
import React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import Account from "../../src/pages/account.jsx";

const member = {
  token: "jwt-test-token",
  user: { id: 8, email: "member@example.com", role: "CUSTOMER" },
};

function response(data, ok = true, status = 200) {
  return { ok, status, json: async () => data };
}

function open(path) {
  window.history.pushState({}, "", path);
  return render(<Account />);
}

function fillSignUpForm() {
  fireEvent.change(screen.getByLabelText("First name"), { target: { value: "Demo" } });
  fireEvent.change(screen.getByLabelText("Last name"), { target: { value: "Customer" } });
  fireEvent.change(screen.getByLabelText("Tax ID"), { target: { value: "12345678901" } });
  fireEvent.change(screen.getByLabelText("Home address"), { target: { value: "Sabanci University, Istanbul" } });
  fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "demo@example.com" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Demo1234!" } });
  fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "Demo1234!" } });
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.pushState({}, "", "/");
});

describe("why the visitor was sent to sign in", () => {
  test("explains the purchase when they came from checkout", () => {
    open("/sign-in?returnTo=%2Fcheckout");

    expect(screen.getByText("Please sign in to complete your purchase.")).toBeTruthy();
  });

  test("shows nothing extra when they came to sign in by themselves", () => {
    open("/sign-in");

    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText(/complete your purchase/)).toBeNull();
  });

  test("uses a general message for other pages", () => {
    open("/sign-in?returnTo=%2Fproduct%2F7");

    expect(screen.getByText("Please sign in to continue.")).toBeTruthy();
  });

  test("an unsafe return address is ignored and gives no message", () => {
    open("/sign-in?returnTo=https%3A%2F%2Fevil.example%2Fcheckout");

    expect(screen.queryByRole("status")).toBeNull();
  });

  test("an expired session message comes first", () => {
    open("/sign-in?expired=1&returnTo=%2Fcheckout");

    expect(screen.getByText("Your session has expired. Please sign in again.")).toBeTruthy();
    expect(screen.queryByText(/complete your purchase/)).toBeNull();
  });

  test("the sign-up page explains it too", () => {
    open("/create-account?returnTo=%2Fcheckout");

    expect(screen.getByText("Create an account to complete your purchase.")).toBeTruthy();
  });
});

describe("the links between sign-in and sign-up keep the return address", () => {
  test("Create an account from sign-in", () => {
    open("/sign-in?returnTo=%2Fcheckout");

    expect(screen.getByRole("link", { name: "Create an account" }).getAttribute("href")).toBe(
      "/create-account?returnTo=%2Fcheckout",
    );
  });

  test("Sign in from sign-up", () => {
    open("/create-account?returnTo=%2Fcheckout");

    //the footer has its own plain Sign in link, this checks the one in the sign-up form
    const signIn = within(screen.getByRole("main")).getByRole("link", { name: "Sign in" });
    expect(signIn.getAttribute("href")).toBe("/sign-in?returnTo=%2Fcheckout");
  });

  test("the links stay plain when there is no return address", () => {
    open("/sign-in");

    expect(screen.getByRole("link", { name: "Create an account" }).getAttribute("href")).toBe("/create-account");
  });

  test("an unsafe return address is not passed on", () => {
    open("/sign-in?returnTo=https%3A%2F%2Fevil.example");

    expect(screen.getByRole("link", { name: "Create an account" }).getAttribute("href")).toBe("/create-account");
  });
});

describe("sign up on the way from checkout", () => {
  test("registering keeps the return address, and signing in then goes back to checkout", async () => {
    const fetchMock = vi.fn(async (url) =>
      url.includes("/auth/register") ? response({ id: 9 }, true, 201) : response(member),
    );
    vi.stubGlobal("fetch", fetchMock);
    open("/create-account?returnTo=%2Fcheckout");

    fillSignUpForm();
    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));

    expect(await screen.findByText("Account created successfully! You can now sign in.")).toBeTruthy();
    expect(window.location.pathname).toBe("/sign-in");
    expect(window.location.search).toBe("?returnTo=%2Fcheckout");

    // Signing in now goes straight back to checkout.
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "demo@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Demo1234!" } });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    await waitFor(() => expect(assign).toHaveBeenCalledWith("/checkout"));
  });

  test("registering without a return address goes back to a plain sign-in page", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => response({ id: 9 }, true, 201)));
    open("/create-account");

    fillSignUpForm();
    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));

    expect(await screen.findByText("Account created successfully! You can now sign in.")).toBeTruthy();
    expect(window.location.pathname).toBe("/sign-in");
    expect(window.location.search).toBe("");
  });
});
