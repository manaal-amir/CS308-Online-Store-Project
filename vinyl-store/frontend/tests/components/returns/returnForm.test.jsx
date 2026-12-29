// Tests for the summary line on the return form (SCRUM-241 follow-up).
import React from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ReturnForm from "../../../src/components/returns/returnForm.jsx";
import { summaryText } from "../../../src/utils/returnSummary.js";
import { formatPrice } from "../../../src/utils/productFormat.js";

const items = [
  { orderItemId: 1, productName: "Post", unitPrice: 845, purchasedQuantity: 2, returnableQuantity: 2 },
  { orderItemId: 2, productName: "Blue Train", unitPrice: 0.1, purchasedQuantity: 3, returnableQuantity: 3 },
];

function renderForm(formItems = items) {
  render(<ReturnForm items={formItems} submitting={false} onSubmit={vi.fn()} onCancel={vi.fn()} />);
}

function choose(name, count) {
  fireEvent.change(screen.getByLabelText(`Quantity to return of ${name}`), {
    target: { value: String(count) },
  });
}

afterEach(() => {
  cleanup();
});

describe("summaryText", () => {
  test("is empty when nothing is selected", () => {
    expect(summaryText([])).toBe("");
  });

  test("names the records and adds up the refund exactly", () => {
    expect(summaryText([{ ...items[0], quantity: 2 }])).toBe(
      `You are asking to return 2 × Post. ${formatPrice(1690)} refunded if approved.`,
    );
    // 0.1 × 3 is 0.30000000000000004 without whole-kuruş maths.
    expect(summaryText([{ ...items[1], quantity: 3 }])).toBe(
      `You are asking to return 3 × Blue Train. ${formatPrice(0.3)} refunded if approved.`,
    );
  });

  test("lists several records in plain English", () => {
    const three = [
      { ...items[0], quantity: 1 },
      { ...items[1], quantity: 1 },
      { orderItemId: 3, productName: "Mingus", unitPrice: 100, quantity: 2 },
    ];
    expect(summaryText(three)).toBe(
      `You are asking to return 1 × Post, 1 × Blue Train and 2 × Mingus. ${formatPrice(1045.1)} refunded if approved.`,
    );
  });

  test("leaves the refund out when a price is missing", () => {
    expect(summaryText([{ productName: "Post", quantity: 1 }])).toBe(
      "You are asking to return 1 × Post.",
    );
  });
});

describe("ReturnForm summary", () => {
  test("shows nothing until a quantity is chosen, then follows the choices", () => {
    renderForm();
    const summary = screen.getByRole("status");
    expect(summary.textContent).toBe("");

    choose("Post", 2);
    expect(summary.textContent).toBe(
      `You are asking to return 2 × Post. ${formatPrice(1690)} refunded if approved.`,
    );

    choose("Post", 0);
    expect(summary.textContent).toBe("");
  });
});
