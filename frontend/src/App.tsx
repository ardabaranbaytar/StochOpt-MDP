import { TriangleAlert } from "lucide-react";
import { Loader2 } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useI18n } from "@/i18n/context";
import { describeError } from "@/i18n/describe-error";
import { LocaleProvider } from "@/i18n/LocaleProvider";
import { optimize, simulate } from "@/lib/api";
import { getDemoResult } from "@/lib/demo";
import { DEFAULT_FORM, type FormValues, toOptimizeRequest, toSimulateRequest, validateForm } from "@/lib/form";
import type { AnalysisResult } from "@/lib/types";
import { type ApiStatus, Header, PlainHeader, useApiStatus } from "./components/Header";
import { OrdersView } from "./components/OrdersView";
import { PolicyTab } from "./components/PolicyTab";
import { Sidebar } from "./components/Sidebar";
import { KpiRow, SummaryTab } from "./components/SummaryTab";
import { TrajectoryTab } from "./components/TrajectoryTab";
import { TabPanel, Tabs } from "./components/ui/primitives";

function Console({ status, onBack }: { status: ApiStatus; onBack: () => void }) {
  const { t } = useI18n();
  const tabs = [
    { id: "summary", label: t.tabs.summary },
    { id: "policy", label: t.tabs.policy },
    { id: "trajectory", label: t.tabs.trajectory },
  ];
  const [form, setForm] = useState<FormValues>(DEFAULT_FORM);
  const [tab, setTab] = useState("summary");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [isDemo, setIsDemo] = useState(true);
  const [result, setResult] = useState<AnalysisResult>(getDemoResult);

  const errors = useMemo(() => validateForm(form), [form]);
  const patch = useCallback((p: Partial<FormValues>) => setForm((f) => ({ ...f, ...p })), []);

  async function run() {
    setLoading(true);
    setError(null);
    try {
      const t0 = performance.now();
      const request = toSimulateRequest(form);
      const [opt, sim] = await Promise.all([optimize(toOptimizeRequest(form)), simulate(request)]);
      setResult({ request, optimize: opt, simulate: sim, solveMs: Math.max(1, Math.round(performance.now() - t0)) });
      setIsDemo(false);
    } catch (e) {
      setError(e ?? new Error());
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Header status={status} onToggleSidebar={() => setSidebarOpen((o) => !o)} />
      <div className="flex w-full flex-1 flex-col">
      <section className="relative bg-[url(/raf-kavanoz.jpg)] bg-cover bg-center px-4 py-12 text-center text-[#f7f5ee]">
        <div aria-hidden className="absolute inset-0 bg-[#0b1a14]/75" />
        <div className="relative flex flex-col items-center gap-3">
          <p className="text-xs font-semibold uppercase tracking-[0.4em]">{t.orders.lastChapter}</p>
          <h2 className="font-serif text-5xl italic sm:text-7xl">{t.orders.detailTitle}</h2>
          <button type="button" onClick={onBack} className="text-sm underline-offset-4 hover:underline">
            {t.orders.back}
          </button>
        </div>
      </section>
      <div className="mx-auto w-full max-w-[1400px] px-4 pt-5 lg:px-8">
        <KpiRow result={result} />
      </div>
      <div className="mx-auto grid w-full max-w-[1400px] items-start gap-4 px-4 pb-12 pt-4 lg:grid-cols-[302px_minmax(0,1fr)] lg:px-8">
        <Sidebar
          form={form}
          onChange={patch}
          onRun={() => void run()}
          loading={loading}
          errors={errors}
          open={sidebarOpen}
        />
        <main className="flex min-w-0 flex-col gap-5">
          <section className="min-w-0 rounded-xl border border-line bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-2.5">
              <Tabs items={tabs} value={tab} onChange={setTab} />
              {loading ? (
                <span className="inline-flex items-center gap-2 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" aria-hidden /> {t.run.updating}
                </span>
              ) : (
                isDemo && (
                  <span className="inline-flex items-center gap-2 text-xs text-slate-500">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" aria-hidden />
                    {t.run.example(t.settings.calculate)}
                  </span>
                )
              )}
            </div>

            {error !== null && (
              <div role="alert" className="m-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                {describeError(error, t)}
              </div>
            )}

            <TabPanel id="summary" active={tab === "summary"}>
              <SummaryTab result={result} />
            </TabPanel>
            <TabPanel id="policy" active={tab === "policy"}>
              <PolicyTab opt={result.optimize} leadTime={result.request.bounds.lead_time} />
            </TabPanel>
            <TabPanel id="trajectory" active={tab === "trajectory"}>
              <TrajectoryTab
                trajectory={result.simulate.trajectory}
                opt={result.optimize}
                leadTime={result.request.bounds.lead_time}
              />
            </TabPanel>
          </section>
        </main>
      </div>
      </div>
    </>
  );
}

function Pages() {
  const [details, setDetails] = useState(false);
  const status = useApiStatus();
  if (details)
    return (
      <div className="showroom flex min-h-screen w-full flex-col">
        <Console status={status} onBack={() => setDetails(false)} />
      </div>
    );
  return (
    <div className="showroom flex min-h-screen w-full flex-col">
      <PlainHeader status={status} />
      <OrdersView onDetails={() => {
        setDetails(true);
        window.scrollTo?.(0, 0);
      }} />
    </div>
  );
}

export default function App() {
  return (
    <LocaleProvider>
      <div className="flex min-h-screen w-full flex-col bg-slate-50 text-slate-900">
        <Pages />
      </div>
    </LocaleProvider>
  );
}
