/** What the order rule will ask for over the coming days, if sales keep their average pace. */
import type { ProductPlan } from "./portfolio";

export const FORECAST_DAYS = 14;

export interface Forecast {
  /** Stock on hand plus on the way at the start of each day, after that day's order. */
  levels: number[];
  orders: { day: number; units: number }[]; // day 0 is today
}

export function forecast(plan: ProductPlan, stock: number, days = FORECAST_DAYS): Forecast {
  const levels: number[] = [];
  const orders: Forecast["orders"] = [];
  let position = stock;
  for (let day = 0; day < days; day++) {
    if (plan.s !== null && plan.S !== null && position <= plan.s) {
      const units = Math.ceil(plan.S - position);
      orders.push({ day, units });
      position += units;
    }
    levels.push(Math.round(position));
    position = Math.max(0, position - plan.daily_mean);
  }
  return { levels, orders };
}

export function dayLabel(locale: string, day: number): string {
  const date = new Date();
  date.setDate(date.getDate() + day);
  return new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short" }).format(date);
}
