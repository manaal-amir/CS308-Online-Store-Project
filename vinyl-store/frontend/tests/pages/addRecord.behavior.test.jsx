import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import ManageCatalogue from "../../src/pages/manageCatalogue.jsx";
import { saveAuthSession } from "../../src/utils/authSession.js";

const options = { categories: [{ id: 12, name: "Vinyl" }], artists: [], genres: [] };

function setup({ load = () => Response.json(options), save = () => new Response(null, { status: 201 }) } = {}) {
  saveAuthSession({ token: "manager-token", user: { role: "PRODUCT_MANAGER" } });
  const submit = vi.fn(save);
  vi.stubGlobal("fetch", vi.fn(async (url, request) => {
    if (request.method === "POST") return submit(JSON.parse(request.body));
    if (url.endsWith("/api/products/options")) return load();
    return Response.json([]);
  }));
  render(<ManageCatalogue />);
  fireEvent.click(screen.getByText("Add a record"));
  return submit;
}

const add = () => screen.getByRole("button", { name: /^add record$/i });
function change(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

async function fillDetails() {
  await screen.findByRole("option", { name: "Vinyl" });
  for (const [label, value] of Object.entries({
    "Record name": "Blue Train", Edition: "First pressing", "Serial number": "BT-17",
    Distributor: "Blue Note", "Warranty status": "Covered", Category: "12",
    "Stock quantity": "0", "Selling price": "25.50", Description: "A jazz record.",
  })) change(label, value);
}

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

test.each(["0", "12.75"])("preserves an explicitly entered cost of %s", async (cost) => {
  const submit = setup();
  await fillDetails();
  change(/cost price/i, cost);
  fireEvent.click(add());
  expect(await screen.findByText(/added Blue Train/i)).toBeVisible();
  expect(submit).toHaveBeenCalledWith(expect.objectContaining({ cost: Number(cost), price: 25.5, quantity: 0 }));
  expect(screen.getByLabelText("Record name")).toHaveValue("");
});

test.each([
  ["Category", ""], ["Stock quantity", "-1"], ["Stock quantity", "1.5"],
  ["Selling price", "-1"], ["Selling price", "1.001"], [/cost price/i, "-1"],
  [/cover image/i, "invalid"],
])("blocks submission when %s is %j", async (field, value) => {
  const submit = setup();
  await fillDetails();
  change(field, value);
  fireEvent.click(add());
  expect(screen.getByLabelText(field)).toBeInvalid();
  expect(submit).not.toHaveBeenCalled();
});

test("blocks submission when options fail and allows retry", async () => {
  const load = vi.fn()
    .mockReturnValueOnce(new Response(null, { status: 503 }))
    .mockImplementation(() => Response.json(options));
  const submit = setup({ load });
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(submit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /try again/i }));
  await screen.findByRole("option", { name: "Vinyl" });
  expect(add()).toBeEnabled();
});

test("blocks duplicate saves and retains details for a retry after failure", async () => {
  let finish;
  const pending = new Promise((resolve) => { finish = resolve; });
  const save = vi.fn().mockReturnValueOnce(pending).mockImplementation(() => new Response(null, { status: 201 }));
  const submit = setup({ save });
  await fillDetails();
  const button = add();
  fireEvent.click(button);
  expect(button).toBeDisabled();
  fireEvent.click(button);
  expect(submit).toHaveBeenCalledTimes(1);
  finish(Response.json({ error: "Could not save record" }, { status: 503 }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not save record");
  expect(screen.getByLabelText("Record name")).toHaveValue("Blue Train");
  fireEvent.click(add());
  expect(await screen.findByText(/added Blue Train/i)).toBeVisible();
  expect(submit).toHaveBeenCalledTimes(2);
});
