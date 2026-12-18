// Tests for the product manager's genre page (SCRUM-65 / SCRUM-166).
import React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import ManageGenres, { GenreRow } from "../../src/pages/manageGenres.jsx";
import StaffPanel from "../../src/pages/staffPanel.jsx";
import { getProductOptions } from "../../src/services/manageProductsApi.js";
import { addGenre, removeGenre } from "../../src/services/genresApi.js";
import { saveAuthSession } from "../../src/utils/authSession.js";

vi.mock("../../src/services/manageProductsApi.js", () => ({ getProductOptions: vi.fn() }));
vi.mock("../../src/services/genresApi.js", () => ({ addGenre: vi.fn(), removeGenre: vi.fn() }));
vi.mock("../../src/components/layout/navBar.jsx", () => ({ default: () => <nav /> }));
vi.mock("../../src/components/layout/footer.jsx", () => ({ default: () => <footer /> }));

const manager = { token: "pm-token", user: { id: 3, email: "pm@example.com", role: "PRODUCT_MANAGER" } };
const customer = { token: "cus-token", user: { id: 8, email: "c@example.com", role: "CUSTOMER" } };

const options = {
  categories: [{ id: 1, name: "Vinyl" }],
  artists: [],
  genres: [
    { id: 3, name: "Rock" },
    { id: 1, name: "Jazz" },
    { id: 2, name: "Pop" },
  ],
};

function listedNames() {
  return screen.queryAllByRole("listitem").map((item) => item.querySelector(".genre-row-name").textContent);
}

function typeName(value) {
  fireEvent.change(screen.getByLabelText("Genre name"), { target: { value } });
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: "Add genre" }));
}

async function openPage() {
  saveAuthSession(manager);
  getProductOptions.mockResolvedValue(options);
  render(<ManageGenres />);
  await screen.findByText("Jazz");
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe("listing genres", () => {
  test("shows the genres sorted by name with a count", async () => {
    await openPage();

    expect(listedNames()).toEqual(["Jazz", "Pop", "Rock"]);
    expect(screen.getByText("3 genres")).toBeTruthy();
    expect(getProductOptions).toHaveBeenCalledWith("pm-token", expect.any(AbortSignal));
  });

  test("uses the singular for one genre", async () => {
    saveAuthSession(manager);
    getProductOptions.mockResolvedValue({ ...options, genres: [{ id: 1, name: "Jazz" }] });
    render(<ManageGenres />);

    expect(await screen.findByText("1 genre")).toBeTruthy();
  });

  test("shows a loading message while waiting", () => {
    saveAuthSession(manager);
    getProductOptions.mockReturnValue(new Promise(() => {}));
    render(<ManageGenres />);

    expect(screen.getByText("Loading genres…")).toBeTruthy();
  });

  test("invites the manager to add the first genre when there are none", async () => {
    saveAuthSession(manager);
    getProductOptions.mockResolvedValue({ ...options, genres: [] });
    render(<ManageGenres />);

    expect(await screen.findByText("No genres yet. Add the first one above.")).toBeTruthy();
  });

  test("shows an error when the genres cannot be loaded", async () => {
    saveAuthSession(manager);
    getProductOptions.mockRejectedValue(new Error("The server returned invalid catalogue options."));
    render(<ManageGenres />);

    expect((await screen.findByRole("alert")).textContent).toContain("invalid catalogue options");
  });
});

describe("who can use the page", () => {
  test("a customer is told only product managers can manage genres, and nothing is requested", () => {
    saveAuthSession(customer);
    render(<ManageGenres />);

    expect(screen.getByRole("alert").textContent).toContain("Only product managers");
    expect(getProductOptions).not.toHaveBeenCalled();
  });

  test("a guest is refused and nothing is requested", () => {
    render(<ManageGenres />);

    expect(screen.getByRole("alert").textContent).toContain("Only product managers");
    expect(getProductOptions).not.toHaveBeenCalled();
  });

  test("a product manager has a Genres tab in the staff panel", () => {
    saveAuthSession(manager);
    getProductOptions.mockReturnValue(new Promise(() => {}));
    render(
      <StaffPanel path="/manager/genres">
        <ManageGenres />
      </StaffPanel>,
    );

    const tab = screen.getByRole("link", { name: "Genres" });
    expect(tab.getAttribute("href")).toBe("/manager/genres");
    expect(tab.getAttribute("aria-current")).toBe("page");
  });

  test("a sales manager has no Genres tab", () => {
    saveAuthSession({ token: "sm", user: { id: 4, email: "sm@example.com", role: "SALES_MANAGER" } });
    render(<StaffPanel path="/manager" />);

    expect(screen.queryByRole("link", { name: "Genres" })).toBeNull();
  });
});

describe("adding a genre", () => {
  test("adds the genre, keeps the list sorted, clears the form and says so", async () => {
    await openPage();
    addGenre.mockResolvedValue({ id: 9, name: "Blues", description: "Twelve bars" });
    typeName("  Blues  ");
    fireEvent.change(screen.getByLabelText("Description (optional)"), { target: { value: " Twelve bars " } });

    submit();

    expect(await screen.findByText("Added the genre “Blues”.")).toBeTruthy();
    expect(addGenre).toHaveBeenCalledWith("pm-token", { name: "Blues", description: "Twelve bars" });
    expect(listedNames()).toEqual(["Blues", "Jazz", "Pop", "Rock"]);
    expect(screen.getByLabelText("Genre name").value).toBe("");
    expect(screen.getByLabelText("Description (optional)").value).toBe("");
    expect(screen.getByText("4 genres")).toBeTruthy();
  });

  test("a blank name is refused without calling the API", async () => {
    await openPage();

    typeName("   ");
    submit();

    expect(screen.getByRole("alert").textContent).toBe("Enter a genre name.");
    expect(addGenre).not.toHaveBeenCalled();
  });

  test("a name that exists in another letter case is refused without calling the API", async () => {
    await openPage();

    typeName("jazz");
    submit();

    expect(screen.getByRole("alert").textContent).toBe("A genre called “jazz” already exists.");
    expect(addGenre).not.toHaveBeenCalled();
    expect(listedNames()).toEqual(["Jazz", "Pop", "Rock"]);
  });

  test("shows the API message when the name was added elsewhere a moment ago", async () => {
    await openPage();
    addGenre.mockRejectedValue(
      Object.assign(new Error("A genre with this name already exists"), { status: 409 }),
    );

    typeName("Blues");
    submit();

    expect((await screen.findByRole("alert")).textContent).toBe("A genre with this name already exists");
    expect(listedNames()).toEqual(["Jazz", "Pop", "Rock"]);
    expect(screen.getByLabelText("Genre name").value).toBe("Blues");
  });

  test("limits the name length to what the API accepts", async () => {
    await openPage();

    expect(screen.getByLabelText("Genre name").getAttribute("maxlength")).toBe("50");
    expect(screen.getByLabelText("Description (optional)").getAttribute("maxlength")).toBe("1000");
  });

  test("the add button is disabled while adding, so it cannot be sent twice", async () => {
    await openPage();
    addGenre.mockReturnValue(new Promise(() => {}));

    typeName("Blues");
    submit();

    await waitFor(() => expect(screen.getByRole("button", { name: "Adding…" }).disabled).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Adding…" }));
    expect(addGenre).toHaveBeenCalledTimes(1);
  });
});

describe("removing a genre", () => {
  test("asks first, and explains that records are kept", async () => {
    await openPage();

    fireEvent.click(screen.getByRole("button", { name: "Remove Jazz" }));

    expect(screen.getByText(/Records in this genre are kept, but they will no longer have a genre/)).toBeTruthy();
    expect(removeGenre).not.toHaveBeenCalled();
    expect(listedNames()).toContain("Jazz");
  });

  test("Keep genre goes back without calling the API", async () => {
    await openPage();
    fireEvent.click(screen.getByRole("button", { name: "Remove Jazz" }));

    fireEvent.click(screen.getByRole("button", { name: "Keep genre" }));

    expect(screen.getByRole("button", { name: "Remove Jazz" })).toBeTruthy();
    expect(screen.queryByText(/Records in this genre are kept/)).toBeNull();
    expect(removeGenre).not.toHaveBeenCalled();
  });

  test("confirming removes the genre from the list and says so", async () => {
    await openPage();
    removeGenre.mockResolvedValue({ id: 1, removed: true });
    fireEvent.click(screen.getByRole("button", { name: "Remove Jazz" }));

    fireEvent.click(screen.getByRole("button", { name: "Yes, remove genre" }));

    expect(await screen.findByText("Removed the genre “Jazz”.")).toBeTruthy();
    expect(removeGenre).toHaveBeenCalledWith("pm-token", 1);
    expect(listedNames()).toEqual(["Pop", "Rock"]);
    expect(screen.getByText("2 genres")).toBeTruthy();
  });

  test("a genre someone else already removed (404) is just taken off the list", async () => {
    await openPage();
    removeGenre.mockRejectedValue(Object.assign(new Error("Genre not found"), { status: 404 }));
    fireEvent.click(screen.getByRole("button", { name: "Remove Pop" }));

    fireEvent.click(screen.getByRole("button", { name: "Yes, remove genre" }));

    expect(await screen.findByText("The genre “Pop” was already removed.")).toBeTruthy();
    expect(listedNames()).toEqual(["Jazz", "Rock"]);
  });

  test("any other failure is shown and the genre stays", async () => {
    await openPage();
    removeGenre.mockRejectedValue(new Error("Could not reach the server. Please try again later."));
    fireEvent.click(screen.getByRole("button", { name: "Remove Rock" }));

    fireEvent.click(screen.getByRole("button", { name: "Yes, remove genre" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Could not remove “Rock”. Could not reach the server. Please try again later.",
    );
    expect(listedNames()).toEqual(["Jazz", "Pop", "Rock"]);
  });

  test("other genres cannot be removed while one is being removed", async () => {
    await openPage();
    removeGenre.mockReturnValue(new Promise(() => {}));
    fireEvent.click(screen.getByRole("button", { name: "Remove Jazz" }));

    fireEvent.click(screen.getByRole("button", { name: "Yes, remove genre" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Removing…" }).disabled).toBe(true));
    expect(screen.getByRole("button", { name: "Remove Pop" }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Remove Rock" }).disabled).toBe(true);
  });
});

describe("GenreRow", () => {
  test("shows the genre name and a remove button", () => {
    render(
      <ul>
        <GenreRow genre={{ id: 5, name: "Folk" }} busy={null} onRemove={() => {}} />
      </ul>,
    );

    const row = screen.getByRole("listitem");
    expect(within(row).getByText("Folk")).toBeTruthy();
    expect(within(row).getByRole("button", { name: "Remove Folk" })).toBeTruthy();
  });
});
