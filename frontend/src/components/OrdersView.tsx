import { Download, FileUp, Loader2, TriangleAlert } from "lucide-react";
import { type DragEvent, useRef, useState } from "react";
import { useI18n } from "@/i18n/context";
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

const DEFAULT_COSTS: OrderCosts = { order_cost: 250, holding: 0.5, shortage: 12, lead_time: 3 };

const card = "rounded-xl border border-slate-200 bg-white p-4 shadow-sm";
const button =
  "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-50";

export function OrdersView({ onDetails }: { onDetails: () => void }) {
  const { t, f } = useI18n();
  const o = t.orders;
  const input = useRef<HTMLInputElement>(null);
  const [costs, setCosts] = useState(DEFAULT_COSTS);
  const [csv, setCsv] = useState<{ name: string; text: string } | null>(null);
  const [plans, setPlans] = useState<ProductPlan[] | null>(null);
  const [stock, setStock] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const costsValid =
    costs.order_cost >= 0 &&
    costs.holding > 0 &&
    costs.shortage > 0 &&
    Number.isInteger(costs.lead_time) &&
    costs.lead_time >= 0 &&
    costs.lead_time <= 30;

  async function calculate(file: { name: string; text: string }) {
    setCsv(file);
    setBusy(true);
    setError(null);
    setPlans(null);
    try {
      setPlans((await planPortfolio({ ...costs, products: parseSales(file.text) })).products);
    } catch (e) {
      setError(e ?? new Error());
    } finally {
      setBusy(false);
    }
  }

  async function open(file: File | undefined) {
    if (file && costsValid) await calculate({ name: file.name, text: await file.text() });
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

  return (
    <div className="mx-auto grid w-full max-w-[1560px] items-start gap-5 px-4 pb-12 pt-5 lg:grid-cols-[302px_minmax(0,1fr)] lg:px-6">
      <aside className={cn(card, "order-2 flex flex-col gap-3 lg:order-none")}>
        {(["order_cost", "holding", "shortage", "lead_time"] as const).map((key) => (
          <label key={key} className="flex flex-col gap-1 text-[13px] font-medium text-slate-700">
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
          onClick={() => csv && void calculate(csv)}
          className={cn(button, "bg-blue-600 text-white hover:bg-blue-700")}
        >
          {o.recalculate}
        </button>
        <button type="button" onClick={onDetails} className="text-left text-xs text-blue-600 hover:underline">
          {o.details}
        </button>
      </aside>

      {/* On narrow screens: upload first, then the costs, then the results. */}
      <main className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-5">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDrop}
          className={cn(
            "order-1 flex flex-col items-center gap-3 rounded-xl border-2 lg:order-none border-dashed border-slate-300 bg-white px-4 text-center",
            plans ? "py-4" : "py-14",
          )}
        >
          <FileUp className="h-7 w-7 text-blue-600" aria-hidden />
          <h2 className="text-lg font-bold text-slate-900">{csv ? csv.name : o.title}</h2>
          <p className="text-sm text-slate-500">{o.columns}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              disabled={busy || !costsValid}
              onClick={() => input.current?.click()}
              className={cn(button, "bg-blue-600 text-white hover:bg-blue-700")}
            >
              {o.choose}
            </button>
            <button
              type="button"
              disabled={busy || !costsValid}
              onClick={() => void calculate({ name: o.exampleName, text: example() })}
              className={cn(button, "border border-slate-300 text-slate-700 hover:bg-slate-100")}
            >
              {o.tryExample}
            </button>
          </div>
          <button
            type="button"
            onClick={() => saveBlob(new Blob(["\uFEFF" + example()], { type: "text/csv" }), o.exampleName)}
            className="text-xs text-blue-600 hover:underline"
          >
            {o.downloadExample}
          </button>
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
        </div>

        {busy && (
          <p role="status" className="order-3 inline-flex lg:order-none items-center gap-2 text-sm text-slate-600">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" aria-hidden /> {o.busy}
          </p>
        )}
        {error !== null && (
          <div role="alert" className="order-3 lg:order-none flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            {message(error)}
          </div>
        )}

        {plans && (
          <section className={cn(card, "order-3 min-w-0 lg:order-none")}>
            {total !== null && (
              <p className="mb-3 text-sm text-slate-600">
                <span className={cn("mr-2 text-2xl font-bold", total >= 0 ? "text-emerald-700" : "text-rose-700")}>
                  {total >= 0 ? o.cheaper(f.pct(total, 0)) : o.dearer(f.pct(-total, 0))}
                </span>
                {o.stockouts(
                  planned.reduce((n, p) => n + p.simple_stockout_days, 0),
                  planned.reduce((n, p) => n + p.stockout_days, 0),
                )}
              </p>
            )}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm [&_td]:px-2 [&_th:first-child]:pr-2">
                <thead className="text-xs text-slate-500">
                  <tr className="border-b border-slate-200">
                    <th className="py-2 font-medium">{o.table.product}</th>
                    <th className="font-medium">{o.table.rule}</th>
                    <th className="font-medium">{o.table.stock}</th>
                    <th className="font-medium">{o.table.order}</th>
                    <th className="text-right font-medium">{o.table.compare}</th>
                  </tr>
                </thead>
                <tbody>
                  {plans.map((p) => {
                    const units = stock[p.name] ?? "";
                    const order = units === "" ? null : orderNow(p, Number(units));
                    const diff = p.simple_cost > 0 ? 1 - p.cost / p.simple_cost : 0;
                    return (
                      <tr key={p.name} className="border-b border-slate-100">
                        <th scope="row" className="py-3 font-semibold text-slate-900">
                          {p.name}
                          {p.tempo_changed && <span className="block text-xs font-normal text-amber-700">{o.tempo}</span>}
                        </th>
                        {p.error ? (
                          <td colSpan={4} className="text-amber-700">
                            {o.productErrors[p.error]}
                          </td>
                        ) : (
                          <>
                            <td>{p.s === null || p.S === null ? o.never : o.rule(p.s, p.S)}</td>
                            <td>
                              <input
                                type="number"
                                min={0}
                                value={units}
                                aria-label={o.stockFor(p.name)}
                                onChange={(e) => setStock({ ...stock, [p.name]: e.target.value })}
                                className="w-20 rounded-lg border border-slate-300 px-2 py-1"
                              />
                            </td>
                            <td className={cn("font-bold", order ? "text-blue-700" : "text-slate-500")}>
                              {order === null ? "–" : order > 0 ? o.orderUnits(order) : o.wait}
                            </td>
                            <td className={cn("text-right", diff >= 0 ? "text-emerald-700" : "text-rose-700")}>
                              {diff >= 0 ? o.cheaper(f.pct(diff, 0)) : o.dearer(f.pct(-diff, 0))}
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>{o.footnote}</span>
              <button type="button" onClick={download} className={cn(button, "border border-slate-300 text-slate-700 hover:bg-slate-100")}>
                <Download className="h-4 w-4" aria-hidden /> {o.download}
              </button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
