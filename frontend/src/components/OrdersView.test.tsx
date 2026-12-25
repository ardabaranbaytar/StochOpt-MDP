import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";

const plan = (name: string, s: number, S: number) => ({
  name,
  error: null,
  s,
  S,
  daily_mean: 10,
  cost: 80,
  simple_cost: 100,
  stockout_days: 1,
  simple_stockout_days: 0,
  test_days: 36,
  tempo_changed: false,
});

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            url === "/api/v1/portfolio"
              ? { products: [plan("Water 19 L", 82, 227), plan("Soda 6-pack", 29, 119), plan("Ayran", 13, 76)] }
              : { status: "ok" },
          ),
          { headers: { "content-type": "application/json" } },
        ),
      ),
    ),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("order list", () => {
  it("shows what to order, and an order made leaves the list", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Try with sample data" }));

    expect(await screen.findByText("2 products need an order")).toBeInTheDocument();
    expect(screen.getByText("167 units")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "I ordered Water 19 L" }));
    expect(screen.getByText("1 product needs an order")).toBeInTheDocument();
    expect(screen.getByLabelText("Stock of Water 19 L")).toHaveValue(227);
    // sample numbers are never written over the visitor's own
    expect(localStorage.getItem("stochopt.stock")).toBeNull();
  });
});
