import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import CatalogueRecords from "../../../src/components/records/catalogueRecords.jsx";

afterEach(() => vi.unstubAllGlobals());

function setup() {
  let records = [{ id: 17, name: "Blue Train", quantity: 8 }, { id: 29, name: "Time Out", quantity: 4 }];
  let finish;
  const pending = new Promise((resolve) => { finish = resolve; });
  const update = vi.fn(() => pending);
  vi.stubGlobal("fetch", vi.fn(async (url, request) =>
    request?.method === "PATCH" ? update(url, request) : Response.json(records)));
  render(<CatalogueRecords token="manager-token" version={0} />);
  return {
    update,
    updateFromServer(quantity) {
      records = [records[0], { ...records[1], quantity }];
      finish(new Response(null, { status: 204 }));
    },
  };
}

test.each(["", "-1", "1.5", "2147483648"])("rejects stock quantity %j without sending an update", async (quantity) => {
  const { update } = setup();
  const field = await screen.findByRole("spinbutton", { name: "Stock for Time Out" });
  fireEvent.change(field, { target: { value: quantity } });
  fireEvent.submit(field.form);
  expect(screen.getByRole("alert")).toHaveTextContent(/whole.number stock/i);
  expect(update).not.toHaveBeenCalled();
});

test("saves stock for the selected record once and refreshes it from the catalogue", async () => {
  const { update, updateFromServer } = setup();
  const field = await screen.findByRole("spinbutton", { name: "Stock for Time Out" });
  const button = screen.getByRole("button", { name: "Save stock for Time Out" });
  expect(field).toHaveValue(4);
  fireEvent.change(field, { target: { value: "9" } });
  fireEvent.click(button);
  expect(button).toBeDisabled();
  fireEvent.click(button);
  expect(update).toHaveBeenCalledTimes(1);
  expect(update).toHaveBeenCalledWith(expect.stringMatching(/\/api\/products\/29\/stock$/),
    expect.objectContaining({ body: JSON.stringify({ quantity: 9 }) }));

  updateFromServer(9);
  expect(await screen.findByText(/updated stock for Time Out/i)).toBeVisible();
  expect(await screen.findByRole("spinbutton", { name: "Stock for Time Out" })).toHaveValue(9);
  expect(screen.getByRole("spinbutton", { name: "Stock for Blue Train" })).toHaveValue(8);
});
