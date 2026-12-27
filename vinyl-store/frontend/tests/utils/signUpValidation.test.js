import { describe, expect, test } from "vitest";
import { passwordProblem, signUpProblem } from "../../src/utils/signUpValidation.js";
import { validateCheckout } from "../../src/utils/checkoutValidation.js";

const validUser = {
  name: "Ayesha",
  lastname: "Musharaf",
  taxId: "12345678901",
  homeAddress: "Orta Mahalle, Tuzla, Istanbul",
};

describe("passwordProblem", () => {
  test("accepts a password with a letter, a number and spaces inside", () => {
    expect(passwordProblem("Vinyl 1234!")).toBe("");
    expect(passwordProblem("şifreğüçö1")).toBe("");
  });

  test.each([
    ["short1", "Password must be at least 8 characters."],
    ["        ", "Password can not start or end with a space."],
    [" Vinyl1234", "Password can not start or end with a space."],
    ["Vinyl1234 ", "Password can not start or end with a space."],
    ["abcdefgh", "Password must have at least one letter and one number."],
    ["12345678", "Password must have at least one letter and one number."],
    ["ğ".repeat(37) + "1", "Password is too long. Please use a shorter password."],
  ])("refuses %j", (password, message) => {
    expect(passwordProblem(password)).toBe(message);
  });
});

describe("signUpProblem", () => {
  test("accepts a valid sign-up", () => {
    expect(signUpProblem(validUser)).toBe("");
  });

  test.each(["Çağla", "Ayşe Gül", "Jean-Luc", "O'Brien", "İlkay"])("accepts the name %j", (name) => {
    expect(signUpProblem({ ...validUser, name, lastname: name })).toBe("");
  });

  test.each(["Ayesha1", "<script>", "-Ayesha", "@yesha"])("refuses the name %j", (name) => {
    expect(signUpProblem({ ...validUser, name })).toBe(
      "First name can only contain letters, spaces, apostrophes and hyphens."
    );
  });

  test.each(["1", "123456789", "123456789012", "12345 67890"])("refuses the tax id %j", (taxId) => {
    expect(signUpProblem({ ...validUser, taxId })).toBe("Tax ID must be 10 or 11 digits.");
  });

  test("accepts 10 and 11 digit tax ids", () => {
    expect(signUpProblem({ ...validUser, taxId: "1234567890" })).toBe("");
  });

  test("refuses a short address and lists missing fields first", () => {
    expect(signUpProblem({ ...validUser, homeAddress: "Street" })).toBe(
      "Home address must be at least 10 characters."
    );
    expect(signUpProblem({ ...validUser, name: "" })).toBe("First name is required.");
  });
});

describe("validateCheckout cardholder", () => {
  const form = {
    address: "Orta Mahalle, Tuzla, Istanbul",
    cardHolder: "Ayesha Musharaf",
    cardNumber: "4242 4242 4242 4242",
    expiryMonth: "12",
    expiryYear: String(new Date().getFullYear() + 2),
    cvv: "123",
  };

  test.each(["ÇAĞLA ÖZTÜRK", "J. SMITH", "Anne-Marie Lee"])("accepts %j", (cardHolder) => {
    expect(validateCheckout({ ...form, cardHolder }).cardHolder).toBeUndefined();
  });

  test.each(["12345", "Test <b>", "@@@"])("refuses %j", (cardHolder) => {
    expect(validateCheckout({ ...form, cardHolder }).cardHolder).toBe(
      "Use only letters for the cardholder name."
    );
  });
});
