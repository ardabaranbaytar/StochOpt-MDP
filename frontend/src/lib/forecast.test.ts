import { describe, expect, it } from "vitest";
import { forecast } from "./forecast";
import type { ProductPlan } from "./portfolio";

const plan = { s: 13, S: 76, daily_mean: 10 } as ProductPlan;

describe("forecast", () => {
  it("orders on the day the level reaches the limit, and again later", () => {
    const f = forecast(plan, 50);
    expect(f.levels).toHaveLength(14);
    expect(f.orders).toEqual([
      { day: 4, units: 66 },
      { day: 11, units: 70 },
    ]);
  });

  it("orders today when already at the limit", () => {
    expect(forecast(plan, 13).orders[0]).toEqual({ day: 0, units: 63 });
  });

  it("never orders without a rule", () => {
    expect(forecast({ ...plan, s: null, S: null }, 0).orders).toEqual([]);
  });
});
