import { ChartLine, Download, FileUp, Loader2, Settings2, TriangleAlert, Upload } from "lucide-react";
import { type DragEvent, useRef, useState } from "react";
import { useI18n } from "@/i18n/context";
import { forecast } from "@/lib/forecast";
import { describeError } from "@/i18n/describe-error";
import { planPortfolio, saveBlob } from "@/lib/api";
import {
  exampleCsv,
  type OrderCosts,
  orderNow,
  parseSales,
  type ProductPlan,
  SalesError,
  saving,
} from "@/lib/portfolio";
import { cn } from "@/lib/utils";
import { OrderCalendar } from "./OrderCalendar";
import { StockChart } from "./StockChart";

const DEFAULT_COSTS: OrderCosts = { order_cost: 250, holding: 0.5, shortage: 12, lead_time: 3 };

const card = "rounded-2xl bg-white p-5 shadow-[0_10px_30px_-18px_rgba(23,34,143,0.45)]";
const STOCK_KEY = "stochopt.stock";
const EXAMPLE_STOCK = [60, 18, 50];
const LIST_KEY = "stochopt.list";
const WORSE_BY = 1.02; // the rule of thumb has to win clearly before we warn
const ghost = "font-semibold text-brand hover:underline";
const onBand = "border border-white/30 text-white hover:bg-white/10";
const lime = "bg-lime text-slate-900 hover:brightness-95";

/** Stock the visitor typed, kept in this browser only. */
function savedStock(): Record<string, string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STOCK_KEY) ?? "{}");
    return value && typeof value === "object" ? (value as Record<string, string>) : {};
  } catch {
    return {};
  }
}

interface SavedList {
  csv: { name: string; text: string };
  plans: ProductPlan[];
  costs: OrderCosts;
}

/** The last list made from the visitor's own file, kept in this browser only. */
function savedList(): SavedList | null {
  try {
    const value = JSON.parse(localStorage.getItem(LIST_KEY) ?? "null") as SavedList | null;
    return value && Array.isArray(value.plans) && typeof value.csv?.name === "string" ? value : null;
  } catch {
    return null;
  }
}

function store(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // private browsing or a full store: the data simply lasts until the page is closed
  }
}

const worse = (p: ProductPlan) => p.error === null && p.cost > p.simple_cost * WORSE_BY;

const button =
  "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-50";

export function OrdersView({ onDetails }: { onDetails: () => void }) {
  const { t, f } = useI18n();
  const o = t.orders;
  const input = useRef<HTMLInputElement>(null);
  const [saved] = useState(savedList);
  const [costs, setCosts] = useState(saved?.costs ?? DEFAULT_COSTS);
  const [csv, setCsv] = useState<{ name: string; text: string } | null>(saved?.csv ?? null);
  const [plans, setPlans] = useState<ProductPlan[] | null>(saved?.plans ?? null);
  const [stock, setStock] = useState<Record<string, string>>(savedStock);
  const [isExample, setIsExample] = useState(false);
  const [showCosts, setShowCosts] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [charted, setCharted] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const costsValid =
    costs.order_cost >= 0 &&
    costs.holding > 0 &&
    costs.shortage > 0 &&
    Number.isInteger(costs.lead_time) &&
    costs.lead_time >= 0 &&
    costs.lead_time <= 30;

  async function calculate(file: { name: string; text: string }, example = false) {
    setCsv(file);
    setBusy(true);
    setError(null);
    setPlans(null);
    try {
      const result = (await planPortfolio({ ...costs, products: parseSales(file.text) })).products;
      setPlans(result);
      if (!example) store(LIST_KEY, { csv: file, plans: result, costs });
    } catch (e) {
      setError(e ?? new Error());
    } finally {
      setBusy(false);
    }
  }

  async function open(file: File | undefined) {
    if (!file || !costsValid) return;
    setIsExample(false);
    setStock(savedStock());
    await calculate({ name: file.name, text: await file.text() });
  }

  async function tryExample() {
    setIsExample(true);
    setStock(Object.fromEntries(o.exampleProducts.map((name, i) => [name, String(EXAMPLE_STOCK[i])])));
    await calculate({ name: o.exampleName, text: example() }, true);
  }

  function forget() {
    store(LIST_KEY, null);
    store(STOCK_KEY, null);
    setPlans(null);
    setCsv(null);
    setStock({});
    setIsExample(false);
    setError(null);
  }

  function changeStock(name: string, units: string) {
    if (Number(units) < 0) return;
    const next = { ...stock, [name]: units };
    setStock(next);
    if (isExample) return; // invented numbers must not overwrite the visitor's own
    store(STOCK_KEY, next);
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    void open(e.dataTransfer.files[0]);
  };

  const example = () => exampleCsv(o.csvHeader, o.exampleProducts);
  const message = (e: unknown) =>
    e instanceof SalesError ? o.fileErrors[e.code](e.line ?? 0) : describeError(e, t);

  function download() {
    const rows = [o.exportHeader];
    for (const p of plans ?? []) {
      const units = stock[p.name];
      rows.push(
        [
          `"${p.name.replace(/"/g, '""').replace(/^[=+\-@]/, "'$&")}"`,
          p.s ?? "",
          p.S ?? "",
          units ? orderNow(p, Number(units)) : "",
        ].join(";"),
      );
    }
    saveBlob(new Blob(["\uFEFF" + rows.join("\n")], { type: "text/csv" }), o.exportName);
  }

  const total = plans ? saving(plans) : null;
  const planned = plans?.filter((p) => p.error === null) ?? [];
  const toOrder = planned
    .map((p) => ({ plan: p, stock: stock[p.name] ?? "" }))
    .filter((r) => r.stock !== "" && Number(r.stock) >= 0 && orderNow(r.plan, Number(r.stock)) > 0)
    .map((r) => ({ ...r, units: orderNow(r.plan, Number(r.stock)) }));
  const ahead = planned
    .filter((p) => (stock[p.name] ?? "") !== "" && Number(stock[p.name]) >= 0)
    .map((p) => ({ name: p.name, forecast: forecast(p, Number(stock[p.name])) }));
  const missing = planned.filter((p) => (stock[p.name] ?? "") === "").length;
  let headline = o.noneToday;
  if (planned.length === 0) headline = o.nothingPlanned;
  else if (toOrder.length > 0) headline = o.waiting(toOrder.length);
  else if (missing > 0) headline = o.enterStock;

  const costFields = (
    <section className={cn(card, "flex flex-wrap items-end gap-3 text-slate-900")}>
      {(["order_cost", "holding", "shortage", "lead_time"] as const).map((key) => (
        <label key={key} className="flex min-w-40 flex-1 flex-col gap-1 text-[13px] font-medium text-slate-700">
          {o.costs[key]}
          <input
            type="number"
            min={0}
            step={key === "lead_time" ? 1 : "any"}
            value={Number.isNaN(costs[key]) ? "" : costs[key]}
            onChange={(e) => setCosts({ ...costs, [key]: e.target.valueAsNumber })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
      ))}
      <button
        type="button"
        disabled={!csv || busy || !costsValid}
        onClick={() => csv && void calculate(csv, isExample)}
        className={cn(button, "bg-brand text-white hover:bg-brand-deep")}
      >
        {o.recalculate}
      </button>
    </section>
  );

  const errorBox = error !== null && (
    <div role="alert" className="flex items-start gap-2 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      {message(error)}
    </div>
  );

  return (
    <main onDragOver={(e) => e.preventDefault()} onDrop={onDrop} className="flex w-full flex-1 flex-col bg-[#eef0fb]">
      <input
        ref={input}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        aria-label={o.choose}
        onChange={(e) => {
          void open(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      <div className="bg-brand pb-10 pt-6 text-white">
        <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-5 px-4 lg:px-8">
          <div className="flex flex-wrap items-center justify-end gap-2">
            {plans && (
              <button type="button" onClick={() => input.current?.click()} className={cn(button, onBand, "mr-auto")}>
                <Upload className="h-4 w-4" aria-hidden /> {csv?.name}
              </button>
            )}
            <button type="button" aria-expanded={showCosts} onClick={() => setShowCosts(!showCosts)} className={cn(button, onBand)}>
              <Settings2 className="h-4 w-4" aria-hidden /> {o.costsButton}
            </button>
          </div>
          {showCosts && costFields}

          {!plans && (
            <div className="grid items-center gap-8 py-6 lg:grid-cols-[1.15fr_1fr] lg:py-12">
              <p className="font-display text-6xl font-bold uppercase leading-[0.92] sm:text-7xl lg:text-8xl">
                {o.heroTop}
                <span className="block text-lime">{o.heroBottom}</span>
              </p>
              <div className="flex flex-col items-start gap-4 rounded-2xl bg-white p-6 text-slate-900 shadow-2xl sm:p-8">
                <FileUp className="h-9 w-9 text-brand" aria-hidden />
                <h2 className="text-3xl font-bold">{o.title}</h2>
                <p className="text-slate-500">{o.columns}</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy || !costsValid} onClick={() => input.current?.click()} className={cn(button, "bg-brand text-white hover:bg-brand-deep")}>
                    {o.choose}
                  </button>
                  <button type="button" disabled={busy || !costsValid} onClick={() => void tryExample()} className={cn(button, lime)}>
                    {o.tryExample}
                  </button>
                </div>
                {errorBox}
                <button
                  type="button"
                  onClick={() => saveBlob(new Blob(["\uFEFF" + example()], { type: "text/csv" }), o.exampleName)}
                  className="text-sm text-brand hover:underline"
                >
                  {o.downloadExample}
                </button>
              </div>
            </div>
          )}

          {busy && (
            <p role="status" className="inline-flex items-center gap-2 text-sm">
              <Loader2 className="h-4 w-4 animate-spin text-lime" aria-hidden /> {o.busy}
            </p>
          )}
          {plans && errorBox}

          {plans && (
            <section>
              <p className="font-semibold uppercase tracking-widest text-lime">{o.today}</p>
              <h2 aria-live="polite" className="text-5xl font-bold uppercase leading-none sm:text-7xl">
                {headline}
              </h2>
              {toOrder.length > 0 && missing > 0 && <p className="mt-2 text-sm text-blue-100">{o.missing(missing)}</p>}
              <ul className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-4">
                {toOrder.map(({ plan, stock: units, units: order }) => (
                  <li key={plan.name} className="rounded-2xl bg-white p-5 text-slate-900 shadow-2xl">
                    <p className="text-lg font-semibold">{plan.name}</p>
                    <p className="my-2 font-display text-7xl font-bold leading-none text-brand">{o.units(order)}</p>
                    <p className="mb-4 text-sm font-medium text-rose-700">{o.stockLine(Number(units), plan.s ?? 0)}</p>
                    {worse(plan) && <p className="mb-3 text-[13px] text-amber-700">{o.worse}</p>}
                    <button
                      type="button"
                      aria-label={o.orderedFor(plan.name)}
                      onClick={() => changeStock(plan.name, String(Number(units) + order))}
                      className={cn(button, lime, "w-full")}
                    >
                      {o.ordered}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-5 px-4 pb-12 pt-6 lg:px-8">
      {plans && (
        <>
          {ahead.length > 0 && <OrderCalendar rows={ahead} />}

          <section className={card}>
            <div className="flex justify-between text-xs text-slate-500">
              <span>{o.allProducts}</span>
              <span>{o.table.stock}</span>
            </div>
            <ul className="divide-y divide-slate-100">
              {plans.map((p) => {
                const units = stock[p.name] ?? "";
                const full = p.S && p.S > 0 ? p.S : 0;
                const low = p.s !== null && units !== "" && Number(units) <= p.s;
                return (
                  <li key={p.name} className="grid grid-cols-[minmax(0,1fr)_6rem] items-center gap-3 sm:grid-cols-[minmax(90px,200px)_minmax(0,1fr)_6rem] py-3 text-sm">
                    <span className="font-semibold text-slate-900">
                      {p.error || units === "" || p.s === null ? (
                        p.name
                      ) : (
                        <button
                          type="button"
                          aria-expanded={charted === p.name}
                          onClick={() => setCharted(charted === p.name ? null : p.name)}
                          className="inline-flex items-center gap-1.5 text-left hover:text-brand"
                        >
                          <ChartLine className="h-4 w-4 shrink-0 text-brand" aria-hidden />
                          {p.name}
                        </button>
                      )}
                      {p.tempo_changed && <span className="block text-xs font-normal text-amber-700">{o.tempo}</span>}
                      {worse(p) && <span className="block text-xs font-normal text-amber-700">{o.worse}</span>}
                      {(p.pack ?? 1) > 1 && <span className="block text-xs font-normal text-slate-500">{o.rounded(p.pack ?? 1)}</span>}
                    </span>
                    {p.error ? (
                      <span className="col-span-2 text-amber-700">{o.productErrors[p.error]}</span>
                    ) : (
                      <>
                        {p.s === null || !full ? (
                          <span className="order-last col-span-2 text-slate-500 sm:order-none sm:col-span-1">{o.never}</span>
                        ) : (
                          <span aria-hidden className="relative order-last col-span-2 h-2.5 rounded-full bg-slate-100 sm:order-none sm:col-span-1">
                            <span
                              className={cn("block h-full rounded-full", low ? "bg-rose-500" : "bg-emerald-500")}
                              style={{ width: `${Math.min(100, (100 * Math.max(0, Number(units))) / full)}%` }}
                            />
                            <span
                              className="absolute -top-1 h-[18px] w-0.5 bg-slate-800"
                              style={{ left: `${Math.min(100, (100 * p.s) / full)}%` }}
                            />
                          </span>
                        )}
                        <input
                          type="number"
                          min={0}
                          value={units}
                          aria-label={o.stockFor(p.name)}
                          // stock cannot be negative: the minus sign never reaches the field
                          onKeyDown={(e) => e.key === "-" && e.preventDefault()}
                          onChange={(e) => changeStock(p.name, e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-2 py-1"
                        />
                      </>
                    )}
                    {charted === p.name && p.s !== null && ahead.some((r) => r.name === p.name) && (
                      <div className="order-last col-span-full">
                        <StockChart limit={p.s} forecast={ahead.find((r) => r.name === p.name)!.forecast} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
            {total !== null && (
              <span>
                <strong className={total >= 0 ? "text-emerald-700" : "text-rose-700"}>
                  {total >= 0 ? o.cheaper(f.pct(total, 0)) : o.dearer(f.pct(-total, 0))}
                </strong>
                {" · "}
                {o.stockouts(
                  planned.reduce((n, p) => n + p.simple_stockout_days, 0),
                  planned.reduce((n, p) => n + p.stockout_days, 0),
                )}
              </span>
            )}
            <span className="flex flex-wrap items-center gap-4">
              <button type="button" aria-expanded={showRules} onClick={() => setShowRules(!showRules)} className={ghost}>
                {o.showRules}
              </button>
              <button type="button" onClick={download} className={cn(ghost, "inline-flex items-center gap-1")}>
                <Download className="h-4 w-4" aria-hidden /> {o.download}
              </button>
              <button type="button" onClick={forget} className={ghost}>
                {o.forget}
              </button>
              <button type="button" onClick={onDetails} className={ghost}>
                {o.details}
              </button>
            </span>
          </div>

          {showRules && (
            <section className={cn(card, "overflow-x-auto")}>
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead className="text-xs text-slate-500">
                  <tr className="border-b border-slate-200">
                    <th className="py-2 font-medium">{o.table.product}</th>
                    <th className="font-medium">{o.table.rule}</th>
                    <th className="text-right font-medium">{o.table.compare}</th>
                  </tr>
                </thead>
                <tbody>
                  {planned.map((p) => {
                    const diff = p.simple_cost > 0 ? 1 - p.cost / p.simple_cost : 0;
                    return (
                      <tr key={p.name} className="border-b border-slate-100">
                        <th scope="row" className="py-2 pr-2 font-semibold">{p.name}</th>
                        <td>{p.s === null || p.S === null ? o.never : o.rule(p.s, p.S)}</td>
                        <td className={cn("text-right", diff >= 0 ? "text-emerald-700" : "text-rose-700")}>
                          {diff >= 0 ? o.cheaper(f.pct(diff, 0)) : o.dearer(f.pct(-diff, 0))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-3 text-xs text-slate-500">{o.footnote}</p>
            </section>
          )}
        </>
      )}

      {!plans && (
        <button type="button" onClick={onDetails} className={cn(ghost, "self-center text-sm")}>
          {o.details}
        </button>
      )}
      </div>
    </main>
  );
}
