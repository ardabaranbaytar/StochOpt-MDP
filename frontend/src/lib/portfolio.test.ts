import { describe, expect, it } from "vitest";
import { exampleCsv, orderNow, parseSales, type ProductPlan, SalesError, saving } from "./portfolio";

const plan = (over: Partial<ProductPlan>): ProductPlan => ({
  name: "a",
  error: null,
  s: 10,
  S: 50,
  daily_mean: 5,
  cost: 90,
  simple_cost: 100,
  stockout_days: 1,
  simple_stockout_days: 3,
  test_days: 36,
  tempo_changed: false,
  ...over,
});

const code = (text: string) => {
  try {
    parseSales(text);
  } catch (e) {
    return [(e as SalesError).code, (e as SalesError).line];
  }
};

describe("parseSales", () => {
  it("sums rows per product and day and fills missing days with 0", () => {
    const csv = "Tarih;Ürün;Adet\n01.03.2026;Su;4\n01.03.2026;Su;1\n03.03.2026;Su;2\n2026-03-02;Soda;7";
    expect(parseSales(csv)).toEqual([
      { name: "Su", sales: [5, 0, 2] },
      { name: "Soda", sales: [0, 7, 0] },
    ]);
  });

  it("names the problem and the line", () => {
    expect(code("a,b\n1,2")).toEqual(["columns", undefined]);
    expect(code("date,product,quantity\n31.02.2026,x,1")).toEqual(["date", 2]);
    expect(code("date,product,quantity\n2026-01-01,x,1.5")).toEqual(["quantity", 2]);
    expect(code("date,product,quantity\n")).toEqual(["empty", undefined]);
  });

  it("accepts common column titles in capitals and in other words", () => {
    for (const header of ["DATE;PRODUCT;QUANTITY", "Satış Tarihi;Ürün Adı;Satış_Adedi", "TARİH;ÜRÜN;MİKTAR", "DATUM;ARTIKEL;MENGE"]) {
      expect(parseSales(`${header}\n2026-01-01;x;1\n2026-01-02;x;2`)).toEqual([{ name: "x", sales: [1, 2] }]);
    }
  });

  it("reads its own example file", () => {
    const products = parseSales(exampleCsv("date;product;quantity", ["a", "b", "c"]));
    expect(products.map((p) => p.sales.length)).toEqual([120, 120, 120]);
  });
});

describe("orders", () => {
  it("orders up to S only at or below s", () => {
    expect(orderNow(plan({}), 10)).toBe(40);
    expect(orderNow(plan({}), 11)).toBe(0);
    expect(orderNow(plan({ s: null, S: null }), 0)).toBe(0);
  });

  it("sums the saving over planned products only", () => {
    expect(saving([plan({}), plan({ error: "short", cost: 0, simple_cost: 0 })])).toBeCloseTo(0.1);
    expect(saving([plan({ error: "short" })])).toBeNull();
  });
});
