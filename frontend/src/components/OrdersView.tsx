import { ArrowRight, ChartLine, ChevronDown, Download, Loader2, Settings2, TriangleAlert, Upload } from "lucide-react";
import { type DragEvent, Fragment, useRef, useState } from "react";
import { useI18n } from "@/i18n/context";
import { dayLabel, forecast } from "@/lib/forecast";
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
import { Opening } from "./Opening";
import { ShelfStory } from "./ShelfStory";
import { StockChart } from "./StockChart";

const DEFAULT_COSTS: OrderCosts = { order_cost: 250, holding: 0.5, shortage: 12, lead_time: 3 };

const card = "border border-line bg-white p-4";
const WEEK = 7;
const STOCK_KEY = "stochopt.stock";
const EXAMPLE_STOCK = [60, 18, 50];
const LIST_KEY = "stochopt.list";
const WORSE_BY = 1.02; // the rule of thumb has to win clearly before we warn
const ghost = "font-semibold text-brand hover:underline";
const primary = "bg-brand text-white hover:bg-brand-deep";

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
  const { t, f, locale } = useI18n();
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
  // what is being typed; it counts only once the field is left, so a row never jumps mid-number
  const [draft, setDraft] = useState<{ name: string; value: string } | null>(null);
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

  // every product sits in exactly one group
  type Group = "today" | "week" | "ok" | "blank" | "failed";
  const rows = (plans ?? []).map((plan) => {
    const typed = stock[plan.name] ?? "";
    const units = typed === "" ? 0 : Number(typed);
    const ahead = plan.error === null && typed !== "" && units >= 0 ? forecast(plan, units) : null;
    const next = ahead?.orders.find((x) => x.day < WEEK);
    let group: Group = "ok";
    if (plan.error !== null) group = "failed";
    else if (!ahead) group = "blank";
    else if (next) group = next.day === 0 ? "today" : "week";
    const order = group === "today" ? orderNow(plan, units) : (next?.units ?? 0);
    return { plan, typed, units, ahead, next, group, order };
  });
  const count = (group: Group) => rows.filter((r) => r.group === group).length;
  let headline = o.noneToday;
  if (planned.length === 0) headline = o.nothingPlanned;
  else if (count("today") > 0) headline = o.waiting(count("today"));
  else if (count("blank") > 0) headline = o.enterStock;

  const costFields = (
    <section className={cn(card, "flex flex-wrap items-end gap-3")}>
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
        className={cn(button, primary)}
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

  const jar = (r: (typeof rows)[number]) => {
    const p = r.plan;
    const chart = p.error === null && r.ahead && p.s !== null;
    const full = p.S && p.S > 0 ? p.S : 0;
    const share = (value: number) => (full ? `${Math.min(100, Math.max(0, (100 * value) / full))}%` : "0%");
    return (
      <Fragment key={p.name}>
        <li className="flex flex-col items-center gap-2 text-center text-sm">
          <p className="font-serif text-2xl leading-tight text-slate-900">{p.name}</p>

          {/* the jar: filled with what is there, the dashed line is the reorder limit */}
          <div aria-hidden className="flex w-28 flex-col items-center">
            <span className="h-3.5 w-16 rounded-sm bg-[#e3cf96]" />
            <span className="relative block h-40 w-full overflow-hidden rounded-b-2xl rounded-t-3xl border-2 border-[#f7f5ee]/70">
              <span
                className={cn("absolute inset-x-0 bottom-0 transition-[height] duration-700", r.group === "today" ? "bg-[#ff9d8a]" : "bg-[#e3cf96]")}
                style={{ height: share(r.units) }}
              />
              {p.s !== null && full > 0 && (
                <span className="absolute inset-x-0 border-t-2 border-dashed border-[#f7f5ee]" style={{ bottom: share(p.s) }} />
              )}
            </span>
          </div>
          <span aria-hidden className="h-2 w-full bg-[#8a6a45]" />

          {r.group === "today" && (
            <p className="flex items-center gap-1 text-xs font-medium text-[#ff9d8a]">
              <TriangleAlert className="h-3.5 w-3.5" aria-hidden /> {o.low}
            </p>
          )}
          {r.group === "week" && r.next && <p className="text-xs text-slate-500">{o.due(dayLabel(locale, r.next.day))}</p>}
          {p.error && <p className="text-xs text-slate-500">{o.productErrors[p.error]}</p>}
          {p.error === null && p.s === null && <p className="text-xs text-slate-500">{o.never}</p>}
          {p.tempo_changed && <p className="text-xs text-slate-500">{o.tempo}</p>}
          {worse(p) && <p className="text-xs text-slate-500">{o.worse}</p>}
          {(p.pack ?? 1) > 1 && <p className="text-xs text-slate-500">{o.rounded(p.pack ?? 1)}</p>}

          {r.order > 0 && (
            <p className="rotate-[-2deg] border border-dashed border-[#e3cf96] px-4 py-1 text-[#e3cf96]">
              <span className="block text-[11px] uppercase tracking-[0.3em]">{o.table.order}</span>
              <span className="font-serif text-4xl italic leading-none">{r.order}</span>
            </p>
          )}

          {p.error === null && (
            <>
              <label className="flex items-center gap-2 text-xs text-slate-500">
                {o.table.stock}
                <input
                  type="number"
                  min={0}
                  value={draft?.name === p.name ? draft.value : r.typed}
                  aria-label={o.stockFor(p.name)}
                  // stock cannot be negative: the minus sign never reaches the field
                  onKeyDown={(e) => {
                    if (e.key === "-") e.preventDefault();
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                  onChange={(e) => setDraft({ name: p.name, value: e.target.value })}
                  onBlur={() => {
                    if (draft?.name !== p.name) return;
                    changeStock(p.name, draft.value);
                    setDraft(null);
                  }}
                  className="w-20 border border-line bg-transparent px-2 py-1 text-right text-sm text-slate-900 tabular-nums"
                />
              </label>
              <div className="flex items-center justify-center gap-2">
                {r.group === "today" && (
                  <button
                    type="button"
                    aria-label={o.orderedFor(p.name)}
                    onClick={() => changeStock(p.name, String(r.units + r.order))}
                    className={cn(button, primary, "whitespace-nowrap px-3")}
                  >
                    {o.ordered}
                  </button>
                )}
                {chart && (
                  <button
                    type="button"
                    aria-expanded={charted === p.name}
                    aria-label={o.chartFor(p.name)}
                    onClick={() => setCharted(charted === p.name ? null : p.name)}
                    className="p-2 text-brand hover:bg-slate-100"
                  >
                    <ChartLine className="h-4 w-4" aria-hidden />
                  </button>
                )}
              </div>
            </>
          )}
        </li>
        {charted === p.name && chart && (
          <li className="col-span-full">
            <StockChart limit={p.s ?? 0} forecast={r.ahead!} />
          </li>
        )}
      </Fragment>
    );
  };

  const photoButton = "px-7 py-3 text-sm font-semibold uppercase tracking-[0.18em] transition-colors disabled:opacity-50";
  const caps = "text-xs font-semibold uppercase tracking-[0.4em]";

  return (
    <main onDragOver={(e) => e.preventDefault()} onDrop={onDrop} className={cn("flex w-full flex-1 flex-col", plans ? "pb-12" : "snap-story")}>
      <Opening />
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

      {!plans ? (
        <>
          <section data-snap className="relative flex min-h-[calc(100vh-4rem)] scroll-mt-16 flex-col items-center justify-center gap-5 overflow-hidden px-4 py-16 text-center text-[#f7f5ee]">
            <div aria-hidden className="slow-zoom absolute inset-0 bg-[url(/hero-eczane.jpg)] bg-cover bg-center" />
            <div aria-hidden className="absolute inset-0 bg-[#0b1a14]/65" />
            <a href="#story" className="scroll-hint absolute bottom-5 flex flex-col items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.35em] text-[#f7f5ee]/80">
              {o.scrollHint}
              <ChevronDown className="h-5 w-5" aria-hidden />
            </a>
            <div className="relative flex flex-col items-center gap-5">
              <p className={caps}>{o.welcome}</p>
              <p className="font-serif text-7xl font-medium italic leading-none sm:text-9xl">StochOpt</p>
              <p className={caps}>{o.book}</p>
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                <button type="button" disabled={busy || !costsValid} onClick={() => input.current?.click()} className={cn(photoButton, "bg-[#f7f5ee] text-[#14261f] hover:bg-white/90")}>
                  {o.choose}
                </button>
                <button type="button" disabled={busy || !costsValid} onClick={() => void tryExample()} className={cn(photoButton, "border border-[#f7f5ee]/70 text-[#f7f5ee] hover:bg-white/10")}>
                  {o.tryExample}
                </button>
              </div>
              <h2 className="text-2xl italic">{o.title}</h2>
              <p className="text-sm text-[#f7f5ee]/80">{o.columns}</p>
              {errorBox}
              <div className="flex flex-wrap justify-center gap-5 text-sm underline-offset-4">
                <button type="button" onClick={() => saveBlob(new Blob(["\uFEFF" + example()], { type: "text/csv" }), o.exampleName)} className="hover:underline">
                  {o.downloadExample}
                </button>
                <button type="button" aria-expanded={showCosts} onClick={() => setShowCosts(!showCosts)} className="hover:underline">
                  {o.costsButton}
                </button>
              </div>
            </div>
          </section>
          {showCosts && <div className="mx-auto w-full max-w-[1000px] px-4 pt-6">{costFields}</div>}

          <ShelfStory />

          <section data-snap className="grid md:grid-cols-2">
            <div className="min-h-80 bg-[url(/raf-kavanoz.jpg)] bg-cover bg-center" role="img" aria-label={o.photoJars} />
            <div className="flex flex-col items-center justify-center gap-6 bg-[#1f3a30] px-8 py-16 text-center">
              <p className="font-serif text-4xl leading-tight sm:text-5xl">
                {o.sloganTop}
                <span className="block italic">{o.sloganBottom}</span>
              </p>
              <button type="button" disabled={busy || !costsValid} onClick={() => input.current?.click()} className={cn(photoButton, "bg-[#f7f5ee] text-[#14261f] hover:bg-white/90")}>
                {o.choose}
              </button>
            </div>
          </section>

          <div data-snap="end" className="flex justify-center px-4 pb-24 pt-14">
            <button
              type="button"
              onClick={onDetails}
              className="group flex cursor-pointer items-center gap-4 rounded-sm bg-[#e3cf96] px-10 py-5 text-base font-semibold uppercase tracking-[0.22em] text-[#14261f] shadow-[0_6px_0_#8a6a45] transition-all hover:-translate-y-0.5 hover:bg-[#f0dfae] hover:shadow-[0_8px_0_#8a6a45] active:translate-y-1 active:shadow-[0_2px_0_#8a6a45]"
            >
              {o.details}
              <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" aria-hidden />
            </button>
          </div>
        </>
      ) : null}

      {plans && (
        <section className="relative bg-[url(/raf-kavanoz.jpg)] bg-cover bg-center px-4 py-14 text-center text-[#f7f5ee]">
          <div aria-hidden className="absolute inset-0 bg-[#0b1a14]/70" />
          <div className="relative flex flex-col items-center gap-4">
            <p className={caps}>{o.book}</p>
            <h2 aria-live="polite" className="text-4xl italic sm:text-6xl">
              {headline}
            </h2>
            <div className="flex flex-wrap justify-center gap-3">
              <button type="button" onClick={() => input.current?.click()} className={cn(button, "border border-[#f7f5ee]/60 text-[#f7f5ee] hover:bg-white/10")}>
                <Upload className="h-4 w-4" aria-hidden /> {csv?.name}
              </button>
              <button type="button" aria-expanded={showCosts} onClick={() => setShowCosts(!showCosts)} className={cn(button, "border border-[#f7f5ee]/60 text-[#f7f5ee] hover:bg-white/10")}>
                <Settings2 className="h-4 w-4" aria-hidden /> {o.costsButton}
              </button>
            </div>
          </div>
        </section>
      )}

      <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-6 px-4 pt-6">
      {plans && showCosts && costFields}

      {busy && (
        <p role="status" className="inline-flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-brand" aria-hidden /> {o.busy}
        </p>
      )}

      {plans && (
        <>
          {errorBox}

          {(["today", "week", "blank", "ok", "failed"] as const).map(
            (group) =>
              count(group) > 0 && (
                <section key={group} aria-label={o.groups[group]}>
                  <h3 className="mb-2 text-center text-3xl italic text-slate-900">
                    {o.groups[group]} <span className="text-xl not-italic text-slate-500">{count(group)}</span>
                  </h3>
                  <ul className="flex flex-wrap items-start justify-center gap-x-4 gap-y-10 border-t border-line pt-6 sm:gap-x-6 [&>li]:w-[9.5rem] sm:[&>li]:w-40 [&>li.col-span-full]:!w-full">
                    {rows.filter((r) => r.group === group).map(jar)}
                  </ul>
                </section>
              ),
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
            {total !== null && (
              <span>
                <strong className="font-semibold text-slate-900">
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

      </div>
    </main>
  );
}
