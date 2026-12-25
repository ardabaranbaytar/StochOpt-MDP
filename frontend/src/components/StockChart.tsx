import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useI18n } from "@/i18n/context";
import { dayLabel, type Forecast } from "@/lib/forecast";

/** The expected stock of one product over the coming days, with the reorder limit. */
export function StockChart({ forecast, limit }: { forecast: Forecast; limit: number }) {
  const { t, locale } = useI18n();
  const data = forecast.levels.map((level, day) => ({ day: dayLabel(locale, day), level }));
  return (
    <div className="h-52 w-full" role="img" aria-label={t.orders.chartLabel}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="#46624f" vertical={false} />
          <XAxis dataKey="day" fontSize={11} tickLine={false} axisLine={false} minTickGap={24} />
          <YAxis width={44} fontSize={11} tickLine={false} axisLine={false} />
          <Tooltip formatter={(v) => [String(v), t.orders.table.stock]} />
          <ReferenceLine
            y={limit}
            stroke="#ff9d8a"
            strokeDasharray="5 4"
            label={{ value: t.orders.limit(limit), position: "insideTopRight", fill: "#ff9d8a", fontSize: 11 }}
          />
          <Area type="stepAfter" dataKey="level" stroke="#e3cf96" strokeWidth={2} fill="#e3cf96" fillOpacity={0.1} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
