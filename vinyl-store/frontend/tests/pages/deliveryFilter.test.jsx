// Clicking the filter that is already selected must not leave the list loading (SCRUM-262).
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import Deliveries from "../../src/pages/deliveries.jsx";
import { saveAuthSession } from "../../src/utils/authSession.js";
import { getDeliveries } from "../../src/services/deliveriesApi.js";

vi.mock("../../src/services/deliveriesApi.js");

beforeEach(() => {
  saveAuthSession({ token: "t", user: { id: 1, role: "PRODUCT_MANAGER" } });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  vi.resetAllMocks();
});

const filterButtons = () => screen.getByRole("group", { name: "Filter deliveries" }).querySelectorAll("button");
const selected = () => [...filterButtons()].find((button) => button.getAttribute("aria-pressed") === "true");

test("clicking the selected filter keeps the list on screen", async () => {
  getDeliveries.mockResolvedValue([]);
  render(<Deliveries embedded />);
  await screen.findByText("No deliveries match this filter.");

  fireEvent.click(selected());

  expect(screen.getByText("No deliveries match this filter.")).toBeInTheDocument();
  expect(screen.queryByText("Loading deliveries…")).not.toBeInTheDocument();
  expect(getDeliveries).toHaveBeenCalledTimes(1);
});

test("clicking the selected filter after a failed load tries again", async () => {
  getDeliveries.mockRejectedValueOnce(new Error("Server unavailable"));
  getDeliveries.mockResolvedValue([]);
  render(<Deliveries embedded />);
  await screen.findByText("Server unavailable");

  fireEvent.click(selected());

  expect(await screen.findByText("No deliveries match this filter.")).toBeInTheDocument();
  expect(getDeliveries).toHaveBeenCalledTimes(2);
});

test("picking another filter still loads it", async () => {
  getDeliveries.mockResolvedValue([]);
  render(<Deliveries embedded />);
  await screen.findByText("No deliveries match this filter.");

  fireEvent.click([...filterButtons()].find((button) => button !== selected()));

  expect(await screen.findByText("No deliveries match this filter.")).toBeInTheDocument();
  expect(getDeliveries).toHaveBeenCalledTimes(2);
});
