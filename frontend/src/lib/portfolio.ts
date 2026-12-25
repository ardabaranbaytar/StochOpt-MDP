/** Sales files for the order list: parsing, an example data set and the order to place today. */

export interface ProductSales {
  name: string;
  sales: number[]; // units per day, oldest first, days without a row are 0
}

export interface ProductPlan {
  name: string;
  error: "short" | "no_sales" | "too_large" | null;
  s: number | null;
  S: number | null;
  daily_mean: number;
  cost: number;
  simple_cost: number;
  stockout_days: number;
  simple_stockout_days: number;
  test_days: number;
  tempo_changed: boolean;
  pack?: number; // s and S are rounded to this many units
}

export interface OrderCosts {
  order_cost: number;
  holding: number;
  shortage: number;
  lead_time: number;
}

export const MAX_PRODUCTS = 20;
export const MAX_DAYS = 731;

export type SalesFileError = "columns" | "date" | "quantity" | "empty" | "products" | "days";

export class SalesError extends Error {
  constructor(
    public code: SalesFileError,
    public line?: number,
  ) {
    super(code);
  }
}

// Written without accents: titles are folded the same way before they are compared.
const COLUMNS = {
  date: ["tarih", "satis tarihi", "islem tarihi", "date", "sales date", "order date", "datum", "verkaufsdatum"],
  name: ["urun", "urun adi", "stok adi", "mal adi", "product", "product name", "item", "item name", "produkt", "produktname", "artikel", "bezeichnung"],
  qty: ["adet", "miktar", "satis adedi", "satis miktari", "quantity", "qty", "units", "units sold", "menge", "anzahl", "stuck"],
};

/** "SATIŞ_ADEDİ", "Satış adedi" and "satis adedi" are the same title; so are "QUANTITY" and "quantity". */
function fold(title: string): string {
  return title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/ı/g, "i")
    .replace(/[\s_]+/g, " ")
    .trim();
}

const DAY_MS = 86_400_000;

/** Days since 1970 for "2026-03-31" or "31.03.2026"; null for anything else. */
function dayNumber(text: string): number | null {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const dotted = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(text);
  const parts = iso ? [iso[1], iso[2], iso[3]] : dotted ? [dotted[3], dotted[2], dotted[1]] : null;
  if (!parts) return null;
  const [y, m, d] = parts.map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.getTime() / DAY_MS;
}

export function parseSales(text: string): ProductSales[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const header = lines[0] ?? "";
  const separator = header.includes(";") ? ";" : header.includes("\t") ? "\t" : ",";
  const cells = (line: string) => line.split(separator).map((c) => c.trim().replace(/^"|"$/g, ""));
  const titles = cells(header).map(fold);
  const find = (names: string[]) => titles.findIndex((title) => names.includes(title));
  const [date, name, qty] = [find(COLUMNS.date), find(COLUMNS.name), find(COLUMNS.qty)];
  if (date < 0 || name < 0 || qty < 0) throw new SalesError("columns");

  const byProduct = new Map<string, Map<number, number>>();
  let first = Infinity;
  let last = -Infinity;
  lines.slice(1).forEach((line, i) => {
    if (!line.trim()) return;
    const row = cells(line);
    const day = dayNumber(row[date] ?? "");
    if (day === null) throw new SalesError("date", i + 2);
    const units = Number(row[qty]);
    if (!row[qty] || !Number.isInteger(units) || units < 0) throw new SalesError("quantity", i + 2);
    const product = (row[name] ?? "").slice(0, 80);
    if (!product) return;
    const days = byProduct.get(product) ?? new Map<number, number>();
    days.set(day, (days.get(day) ?? 0) + units);
    byProduct.set(product, days);
    first = Math.min(first, day);
    last = Math.max(last, day);
  });

  if (byProduct.size === 0) throw new SalesError("empty");
  if (byProduct.size > MAX_PRODUCTS) throw new SalesError("products");
  const span = last - first + 1;
  if (span > MAX_DAYS || span < 2) throw new SalesError("days");
  return [...byProduct].map(([product, days]) => ({
    name: product,
    sales: Array.from({ length: span }, (_, i) => days.get(first + i) ?? 0),
  }));
}

/** Units to order now, given what is in the shop plus what is already on the way. */
export function orderNow(plan: ProductPlan, stock: number): number {
  if (plan.s === null || plan.S === null || stock > plan.s) return 0;
  return plan.S - stock;
}

/** Share saved against the rule of thumb over all products that could be planned; null if none. */
export function saving(plans: ProductPlan[]): number | null {
  const ok = plans.filter((p) => p.error === null);
  const simple = ok.reduce((sum, p) => sum + p.simple_cost, 0);
  if (simple <= 0) return null;
  return 1 - ok.reduce((sum, p) => sum + p.cost, 0) / simple;
}

/** A small invented shop: 120 days, three products, the same file on every visit. */
export function exampleCsv(header: string, names: [string, string, string]): string {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const rows = [header];
  const start = Date.UTC(2026, 0, 1);
  for (let day = 0; day < 120; day++) {
    const date = new Date(start + day * DAY_MS).toISOString().slice(0, 10);
    [22, 9, 4].forEach((mean, i) => {
      const units = Math.max(0, Math.round(mean + (random() + random() - 1) * mean * 0.9));
      rows.push(`${date};${names[i]};${units}`);
    });
  }
  return rows.join("\n");
}
