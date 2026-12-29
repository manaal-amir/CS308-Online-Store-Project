// Tests for the return-after-sign-in helper.
import { describe, expect, test } from "vitest";
import { getSafeReturnTo, isSafeReturnTo, returnToNotice, signInPath, withReturnTo } from "../../src/utils/returnTo.js";

describe("isSafeReturnTo", () => {
  test.each([
    "/checkout",
    "/profile",
    "/wishlist",
    "/account-settings",
    "/orders",
    "/orders/12",
    "/invoice/123",
    "/manager",
    "/manager/deliveries",
    "/manager/catalogue",
    "/manager/comments",
    "/manager/invoices",
    "/manager/genres",
    "/manager/comments/",
    "/product/7",
    "/product/7/",
    "/product/1234",
  ])("allows %s", (path) => {
    expect(isSafeReturnTo(path)).toBe(true);
  });

  test.each([
    ["another site", "https://evil.example/product/7"],
    ["a protocol-relative link", "//evil.example/product/7"],
    ["a javascript link", "javascript:alert(1)"],
    ["a product page with no id", "/product"],
    ["a product page with a non-numeric id", "/product/abc"],
    ["a product page with extra path", "/product/7/extra"],
    ["a product page with a query", "/product/7?x=1"],
    ["a product page with a hash", "/product/7#reviews"],
    ["a product page after a prefix", "/evil/product/7"],
    ["a staff page with a deeper path", "/manager/comments/12"],
    ["a staff page that tries to climb out", "/manager/../admin"],
    ["a staff page with a query", "/manager/comments?x=1"],
    ["a staff page with a hash", "/manager/invoices#top"],
    ["a staff page with digits or capitals", "/manager/Comments1"],
    ["a path that only starts like the staff panel", "/managerial"],
    ["an unknown page", "/admin"],
    ["an empty value", ""],
  ])("rejects %s", (_label, path) => {
    expect(isSafeReturnTo(path)).toBe(false);
  });
});

describe("getSafeReturnTo", () => {
  test("returns an allowed product path from the address", () => {
    expect(getSafeReturnTo("?returnTo=%2Fproduct%2F7")).toBe("/product/7");
  });

  test("returns null for a path that is not allowed", () => {
    expect(getSafeReturnTo("?returnTo=https%3A%2F%2Fevil.example")).toBeNull();
    expect(getSafeReturnTo("?returnTo=%2Fproduct%2Fabc")).toBeNull();
  });

  test("returns null when there is no returnTo", () => {
    expect(getSafeReturnTo("")).toBeNull();
    expect(getSafeReturnTo("?expired=1")).toBeNull();
  });

  test("works when other parameters are present", () => {
    expect(getSafeReturnTo("?expired=1&returnTo=%2Fproduct%2F7")).toBe("/product/7");
  });
});

describe("signInPath", () => {
  test("builds a sign-in address that returns to the page", () => {
    expect(signInPath("/product/7")).toBe("/sign-in?returnTo=%2Fproduct%2F7");
  });

  test("builds an address that getSafeReturnTo can read back", () => {
    const [, search] = signInPath("/product/42").split("?");

    expect(getSafeReturnTo(`?${search}`)).toBe("/product/42");
  });
});

describe("withReturnTo", () => {
  test("adds the return address when the current page has a safe one", () => {
    expect(withReturnTo("/create-account", "?returnTo=%2Fcheckout")).toBe("/create-account?returnTo=%2Fcheckout");
    expect(withReturnTo("/sign-in", "?returnTo=%2Fproduct%2F7")).toBe("/sign-in?returnTo=%2Fproduct%2F7");
  });

  test("leaves the path alone when there is no return address", () => {
    expect(withReturnTo("/create-account", "")).toBe("/create-account");
    expect(withReturnTo("/create-account", "?expired=1")).toBe("/create-account");
  });

  test("never passes on an unsafe address", () => {
    expect(withReturnTo("/sign-in", "?returnTo=https%3A%2F%2Fevil.example")).toBe("/sign-in");
    expect(withReturnTo("/sign-in", "?returnTo=%2F%2Fevil.example")).toBe("/sign-in");
  });

  test("drops other parameters such as expired", () => {
    expect(withReturnTo("/create-account", "?expired=1&returnTo=%2Fcheckout")).toBe(
      "/create-account?returnTo=%2Fcheckout",
    );
  });
});

describe("returnToNotice", () => {
  test("explains the purchase for checkout", () => {
    expect(returnToNotice("/checkout")).toBe("Please sign in to complete your purchase.");
    expect(returnToNotice("/checkout", "create-account")).toBe("Create an account to complete your purchase.");
  });

  test("uses a general message for other pages", () => {
    expect(returnToNotice("/product/7")).toBe("Please sign in to continue.");
    expect(returnToNotice("/orders", "create-account")).toBe("Create an account to continue.");
  });

  test("gives no message without a return address", () => {
    expect(returnToNotice(null)).toBe("");
    expect(returnToNotice("")).toBe("");
  });
});
