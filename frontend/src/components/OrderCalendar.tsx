import { useI18n } from "@/i18n/context";
import { type Forecast, FORECAST_DAYS } from "@/lib/forecast";
import { cn } from "@/lib/utils";

export function dayLabel(locale: string, day: number): string {
  const date = new Date();
  date.setDate(date.getDate() + day);
  return new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short" }).format(date);
}

/** Two weeks at a glance: which product to order on which day. */
export function OrderCalendar({ rows }: { rows: { name: string; forecast: Forecast }[] }) {
  const { t, locale } = useI18n();
  const o = t.orders;
  return (
    <section className="rounded-2xl bg-white p-5 shadow-[0_10px_30px_-18px_rgba(23,34,143,0.45)]">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-3xl font-bold uppercase text-slate-900">{o.calendar}</h2>
        <span className="text-xs text-slate-500">{o.estimate}</span>
      </div>
      <ol className="grid gap-2 sm:grid-cols-7">
        {Array.from({ length: FORECAST_DAYS }, (_, day) => {
          const due = rows.flatMap((r) =>
            r.forecast.orders.filter((x) => x.day === day).map((x) => ({ name: r.name, units: x.units })),
          );
          return (
            <li
              key={day}
              className={cn(
                "min-h-20 rounded-xl p-2",
                due.length ? "bg-brand text-white" : "bg-[#eef0fb] text-slate-400 max-sm:hidden",
              )}
            >
              <p className={cn("text-xs font-semibold uppercase", day === 0 && due.length > 0 && "text-lime")}>
                {day === 0 ? o.today : dayLabel(locale, day)}
              </p>
              {due.map((d) => (
                <p key={d.name} className="mt-1 rounded-md bg-lime px-1.5 py-0.5 text-xs font-semibold text-slate-900">
                  {d.name} · {d.units}
                </p>
              ))}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
