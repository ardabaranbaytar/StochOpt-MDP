import { render, screen, within } from "@testing-library/react";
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

const reply = (products: unknown[]) =>
  vi.fn(() => Promise.resolve(new Response(JSON.stringify({ products }), { headers: { "content-type": "application/json" } })));

const ownFile = () =>
  new File(["date;product;quantity\n2026-01-01;Water 19 L;5\n2026-01-02;Water 19 L;6"], "shop.csv", { type: "text/csv" });

describe("order list", () => {
  it("shows what to order, and an order made leaves the list", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Try with sample data" }));

    expect(await screen.findByText("2 products need an order")).toBeInTheDocument();
    const today = screen.getByRole("region", { name: "Order today" });
    expect(within(today).getByText("167")).toBeInTheDocument();
    // Ayran (50 left, about 10 a day, limit 13) is due within the week
    expect(within(screen.getByRole("region", { name: "This week" })).getByText("Ayran")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Stock chart of Ayran" }));
    expect(screen.getByRole("img", { name: "Expected stock over 14 days" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "I ordered Water 19 L" }));
    expect(screen.getByText("1 product needs an order")).toBeInTheDocument();
    expect(screen.getByLabelText("Stock of Water 19 L")).toHaveValue(227);
    // sample numbers are never written over the visitor's own
    expect(localStorage.getItem("stochopt.stock")).toBeNull();
    expect(localStorage.getItem("stochopt.list")).toBeNull();
  });

  it("keeps the list of an own file across visits until it is deleted", async () => {
    const user = userEvent.setup();
    const first = render(<App />);
    await user.upload(screen.getByLabelText("Choose file"), ownFile());
    await user.type(await screen.findByLabelText("Stock of Water 19 L"), "-60");
    await user.tab(); // the value counts once the field is left
    expect(screen.getByLabelText("Stock of Water 19 L")).toHaveValue(60); // the minus sign is refused
    first.unmount();

    render(<App />);
    expect(screen.getByText("167")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete list" }));
    expect(screen.getByText("Drop your sales file here")).toBeInTheDocument();
    expect(localStorage.getItem("stochopt.list")).toBeNull();
    expect(localStorage.getItem("stochopt.stock")).toBeNull();
  });

  it("does not say there is nothing to order when nothing could be calculated", async () => {
    vi.stubGlobal("fetch", reply([{ ...plan("Milk", 0, 0), error: "short", s: null, S: null }]));
    const user = userEvent.setup();
    render(<App />);
    await user.upload(screen.getByLabelText("Choose file"), ownFile());
    expect(await screen.findByText("No product could be calculated")).toBeInTheDocument();
    expect(screen.queryByText("Nothing to order today")).not.toBeInTheDocument();
  });

  it("warns when the simple rule would have been cheaper", async () => {
    vi.stubGlobal("fetch", reply([{ ...plan("Water 19 L", 82, 227), cost: 130, simple_cost: 100 }]));
    const user = userEvent.setup();
    render(<App />);
    await user.upload(screen.getByLabelText("Choose file"), ownFile());
    expect(await screen.findByText("The simple rule was cheaper here in the past")).toBeInTheDocument();
  });
});
