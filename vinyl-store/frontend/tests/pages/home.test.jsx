import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import Home from "../../src/pages/home.jsx";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function record(id, genre) {
  return { id, name: `Album ${id}`, genre: { name: genre }, category: { name: "Vinyl" }, imageUrl: `/cover-${id}.jpg` };
}

test("On Repeat uses the first four vinyl releases in the server's popularity order", async () => {
  const items = [
    { ...record(1, null), category: "Accessory" },
    record(8, "Rock"), record(5, "Jazz"), record(4, "Jazz"), record(7, "Rock"), record(6, "Jazz"),
  ];
  const request = vi.fn(async () => Response.json(items));
  vi.stubGlobal("fetch", request);
  render(<Home />);
  await screen.findByText("Album 8");
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith("/api/products?sort=popularity", expect.anything());
  expect(screen.getAllByRole("link").filter((link) => link.pathname.startsWith("/product/"))
    .map((link) => link.pathname)).toEqual(["/product/8", "/product/5", "/product/4", "/product/7"]);
  expect(screen.queryByRole("button", { name: "Next genres" })).toBeNull();
  expect(screen.getAllByRole("heading", { name: "Rock" })).toHaveLength(1);
});

test.each([5, 6])("desktop shows five of %i genres and only offers available navigation", async (count) => {
  const items = ["Rock", "Pop", "Jazz", "Classical", "Hip-Hop/Rap", "Electronic"]
    .slice(0, count).map((name, i) => record(i, name));
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(items)));
  render(<Home />);
  const tiles = within(document.getElementById("genres"));
  expect(await tiles.findByRole("link", { name: /Hip-Hop/ })).toHaveAttribute("href", "/shop?genre=Hip-Hop%2FRap");
  expect(tiles.getAllByRole("link")).toHaveLength(5);
  expect(tiles.queryByRole("button", { name: "Previous genres" })).toBeNull();
  if (count === 6) {
    fireEvent.click(tiles.getByRole("button", { name: "Next genres" }));
    expect(tiles.getByRole("heading", { name: "Electronic" })).toBeVisible();
    expect(tiles.getByRole("button", { name: "Previous genres" })).toBeVisible();
  }
  expect(tiles.queryByRole("button", { name: "Next genres" })).toBeNull();
});

test("resizing from the last mobile page restores all five desktop tiles", async () => {
  vi.stubGlobal("innerWidth", 390);
  const items = ["Rock", "Jazz", "Pop", "Blues", "Soul"].map((name, i) => record(i, name));
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(items)));
  render(<Home />);
  const tiles = within(document.getElementById("genres"));
  fireEvent.click(await tiles.findByRole("button", { name: "Next genres" }));
  expect(tiles.getAllByRole("link")).toHaveLength(4);
  expect(tiles.getByRole("heading", { name: "Soul" })).toBeVisible();
  vi.stubGlobal("innerWidth", 900);
  fireEvent.resize(window);
  expect(tiles.getAllByRole("link")).toHaveLength(5);
  expect(tiles.queryByRole("button")).toBeNull();
});

test("genre arrows stop at the ends and use album art for newly added genres", async () => {
  const items = ["Jazz", "Rock", "Pop", "Classical", "Hip-Hop/Rap", "R&B / Soul", "Blues", "Jazz"].map((name, i) => record(i, name));
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(items)));
  render(<Home />);
  const next = await screen.findByRole("button", { name: "Next genres" });
  expect(screen.queryByRole("button", { name: "Previous genres" })).toBeNull();
  expect(next).toHaveTextContent("\u2192");
  fireEvent.click(next);
  const previous = screen.getByRole("button", { name: "Previous genres" });
  expect(previous).toHaveTextContent("\u2190");
  expect(next).toBeVisible();
  //the genre tiles section, the ribbon under the hero links to the same genres
  const link = within(document.getElementById("genres")).getByRole("link", { name: /R&B/ });
  expect(link).toHaveAttribute("href", "/shop?genre=R%26B%20%2F%20Soul");
  expect(link.querySelector("img")).toHaveAttribute("src", "/cover-5.jpg");
  fireEvent.click(next);
  expect(screen.queryByRole("button", { name: "Next genres" })).toBeNull();
  expect(screen.getByRole("heading", { name: "Blues" })).toBeVisible();
  fireEvent.click(previous);
  fireEvent.click(previous);
  expect(screen.queryByRole("button", { name: "Previous genres" })).toBeNull();
  expect(screen.getByRole("heading", { name: "Jazz" })).toBeVisible();
});

test("retry restores both sections and an empty catalogue supplies no fabricated genres", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json([])));
  render(<Home />);
  fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
  expect(await screen.findByText("No genres available yet.")).toBeVisible();
  expect(screen.getByText("No vinyl records available yet.")).toBeVisible();
});

test("the genre chips under the hero link to their genre", async () => {
  const items = ["Jazz", "Rock"].map((name, i) => record(i, name));
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(items)));
  render(<Home />);
  const ribbon = await screen.findByRole("region", { name: "Browse by genre" });
  expect(await within(ribbon).findByRole("link", { name: "Rock" })).toHaveAttribute("href", "/shop?genre=Rock");
});
