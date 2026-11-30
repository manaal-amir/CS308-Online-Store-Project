import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import CatalogueRecords from "../../../src/components/records/catalogueRecords.jsx";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("confirms the selected record, ignores repeated clicks, and leaves other records available", async () => {
  const first = { id: 17, name: "Blue Train", quantity: 8 };
  const second = { id: 29, name: "Time Out", quantity: 4 };
  let records = [first, second];
  let finish;
  const pending = new Promise((resolve) => { finish = resolve; });
  const removeRequest = vi.fn(() => pending);
  vi.stubGlobal("fetch", vi.fn(async (url, request) =>
    request?.method === "DELETE" ? removeRequest(url, request) : Response.json(records)));
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
  render(<CatalogueRecords token="manager-token" version={0} />);
  const button = await screen.findByRole("button", { name: "Remove Time Out" });

  fireEvent.click(button);
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Time Out"));
  expect(removeRequest).not.toHaveBeenCalled();
  expect(button).toBeVisible();

  fireEvent.click(button);
  expect(button).toBeDisabled();
  fireEvent.click(button);
  expect(removeRequest).toHaveBeenCalledTimes(1);
  expect(removeRequest).toHaveBeenCalledWith(expect.stringMatching(/\/api\/products\/29$/),
    expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer manager-token" }) }));

  records = [first];
  finish(new Response(null, { status: 204 }));
  expect(await screen.findByText(/removed Time Out/i)).toBeVisible();
  expect(await screen.findByRole("button", { name: "Remove Blue Train" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Remove Time Out" })).toBeNull();
});
