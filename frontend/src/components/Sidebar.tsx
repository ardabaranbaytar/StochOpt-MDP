import { ChevronDown, FileUp, Play, SlidersHorizontal, Wand2 } from "lucide-react";
import { type DragEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { describeError } from "@/i18n/describe-error";
import { useI18n } from "@/i18n/context";
import type { Messages } from "@/i18n/en";
import type { Formatters } from "@/i18n/format";
import { fitDemand } from "@/lib/api";
import { parseSalesCsv } from "@/lib/analysis";
import { DEFAULT_FORM, type FormError, type FormValues, MAX_SIM_STEPS } from "@/lib/form";
import type { DemandFitResult } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Badge, Button } from "./ui/primitives";

/* --------------------------------------------------------------- inputs */

export function NumberField({
  label,
  hint,
  value,
  onChange,
  step = 1,
  min,
  max,
}: {
  label: string;
  /** Longer explanation, shown as a tooltip. */
  hint?: string;
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
}) {
  const id = useId();
  const [text, setText] = useState(String(value));

  // follow external changes (e.g. parameters imported from a CSV fit)
  useEffect(() => {
    setText((t) => (Number(t) === value ? t : String(value)));
  }, [value]);

  return (
    <div className="flex flex-col justify-between gap-1" title={hint}>
      <label htmlFor={id} className="text-[11px] leading-tight text-slate-600">
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        value={text}
        step={step}
        min={min}
        max={max}
        onChange={(e) => {
          setText(e.target.value);
          const n = e.target.valueAsNumber;
          if (Number.isFinite(n)) onChange(n);
        }}
        onBlur={() => setText(String(value))}
        className="box-border w-full rounded-[7px] border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-[13px] font-semibold text-slate-900 outline-none transition-colors focus:border-blue-600 focus:bg-white"
      />
    </div>
  );
}

const GROUP_TITLE = "mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500";

const GROUP_NOTE = "text-[11px] leading-snug text-slate-500";

function Group({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div>
      <div className={cn(GROUP_TITLE, "mb-1")}>{title}</div>
      <p className={cn(GROUP_NOTE, "mb-2")}>{description}</p>
      <div className="grid grid-cols-2 gap-2">{children}</div>
    </div>
  );
}

function CollapsibleGroup({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={cn(GROUP_TITLE, "mb-0 flex w-full items-center justify-between hover:text-slate-700")}
      >
        {title}
        <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <>
          <p className={cn(GROUP_NOTE, "mb-2 mt-1")}>{description}</p>
          <div className="grid grid-cols-2 gap-2">{children}</div>
        </>
      )}
    </div>
  );
}

/* --------------------------------------------------------- CSV dropzone */

export function CsvDropzone({ onApply }: { onApply: (fit: DemandFitResult) => void }) {
  const { t, f } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fit, setFit] = useState<DemandFitResult | null>(null);
  const [error, setError] = useState<unknown>(null);

  async function handle(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    setFit(null);
    try {
      setFit(await fitDemand(parseSalesCsv(await file.text())));
    } catch (e) {
      setError(e ?? new Error());
    } finally {
      setBusy(false);
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void handle(e.dataTransfer.files[0]);
  };

  return (
    <div className="space-y-2 py-3">
      <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        {t.csv.title}
      </h2>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          "flex flex-col items-center gap-1 rounded-lg border border-dashed px-3 py-4 text-center text-xs transition-colors",
          dragging ? "border-blue-400 bg-blue-50" : "border-slate-300 bg-slate-50",
        )}
      >
        <FileUp className="h-5 w-5 text-slate-500" aria-hidden />
        <span className="text-slate-600">{t.csv.drop}</span>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="text-blue-600 underline-offset-2 hover:underline"
        >
          {t.csv.choose}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          aria-label={t.csv.uploadLabel}
          onChange={(e) => {
            void handle(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {busy && <p className="text-xs text-slate-500">{t.csv.reading}</p>}
      {error !== null && (
        <p role="alert" className="text-xs text-rose-600">
          {describeError(error, t)}
        </p>
      )}
      {fit && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
          <div className="flex items-center justify-between">
            <Badge tone={fit.distribution_type === "poisson" ? "sky" : "amber"}>
              {fit.distribution_type === "poisson" ? t.settings.demand.steady : t.settings.demand.variable}
            </Badge>
            <span className="text-slate-500">{t.csv.days(fit.n)}</span>
          </div>
          <p className="text-slate-600">
            {t.csv.summary(f.num(fit.mu), f.num(fit.variance), f.num(fit.dispersion_index))}
          </p>
          <Button variant="outline" className="h-8 w-full text-xs" onClick={() => onApply(fit)}>
            <Wand2 className="h-3.5 w-3.5" aria-hidden /> {t.csv.apply}
          </Button>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------- sidebar */

const DISTRIBUTIONS = ["poisson", "negative_binomial"] as const satisfies readonly FormValues["demandType"][];

function formErrorText(code: FormError, t: Messages, f: Formatters): string {
  return code === "workload" ? t.formErrors.workload(f.int(MAX_SIM_STEPS)) : t.formErrors[code];
}

export function Sidebar({
  form,
  onChange,
  onRun,
  loading,
  errors,
  open,
  lastRun,
}: {
  form: FormValues;
  onChange: (patch: Partial<FormValues>) => void;
  onRun: () => void;
  loading: boolean;
  errors: FormError[];
  open: boolean;
  /** When the last live calculation finished; null while the example results are shown. */
  lastRun: Date | null;
}) {
  const { t, f } = useI18n();
  const set = <K extends keyof FormValues>(k: K) => (v: FormValues[K]) => onChange({ [k]: v });
  const nb = form.demandType === "negative_binomial";

  return (
    <aside
      aria-label={t.settings.title}
      className={cn(
        "flex-col self-stretch rounded-2xl bg-white shadow-[0_10px_30px_-18px_rgba(23,34,143,0.45)]",
        open ? "flex" : "hidden lg:flex",
      )}
    >
      <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3.5">
        <SlidersHorizontal className="h-[15px] w-[15px] text-slate-500" aria-hidden />
        <h2 className="text-[13px] font-semibold text-slate-900">{t.settings.title}</h2>
      </div>

      <div className="flex flex-1 flex-col justify-between gap-4 p-4">
        <div>
          <div className={GROUP_TITLE}>{t.settings.demand.title}</div>
          <div role="radiogroup" aria-label={t.settings.demand.title} className="grid grid-cols-2 gap-1.5">
            {DISTRIBUTIONS.map((d) => {
              const on = form.demandType === d;
              const plain = d === "poisson" ? t.settings.demand.steady : t.settings.demand.variable;
              const tech = d === "poisson" ? t.settings.demand.steadyTech : t.settings.demand.variableTech;
              return (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => onChange({ demandType: d })}
                  className={cn(
                    "rounded-[7px] border px-1 py-2 transition-colors",
                    on
                      ? "border-blue-600 bg-blue-50 text-blue-700"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
                  )}
                >
                  <span className="block text-[12.5px] font-semibold">{plain}</span>
                  <span className="block font-mono text-[10px] opacity-70">{tech}</span>
                </button>
              );
            })}
          </div>
          <div className="mt-2 font-mono text-[11px] leading-normal text-slate-500">
            {t.settings.demand.summary(f.num(form.mu, 2), f.num(nb ? form.variance : form.mu, 2))}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <NumberField {...t.settings.demand.mean} value={form.mu} onChange={set("mu")} step={0.5} min={0} />
            {nb && <NumberField {...t.settings.demand.spread} value={form.variance} onChange={set("variance")} min={0} />}
          </div>
        </div>

        <Group title={t.settings.costs.title} description={t.settings.costs.description}>
          <NumberField {...t.settings.costs.setup} value={form.setup} onChange={set("setup")} min={0} />
          <NumberField {...t.settings.costs.unitOrder} value={form.unitOrder} onChange={set("unitOrder")} step={0.5} min={0} />
          <NumberField {...t.settings.costs.holding} value={form.holding} onChange={set("holding")} step={0.5} min={0} />
          <NumberField {...t.settings.costs.shortage} value={form.shortage} onChange={set("shortage")} step={0.5} min={0} />
        </Group>

        <Group title={t.settings.planning.title} description={t.settings.planning.description}>
          <NumberField {...t.settings.planning.gamma} value={form.gamma} onChange={set("gamma")} step={0.01} min={0} max={0.995} />
          <NumberField {...t.settings.planning.leadTime} value={form.leadTime} onChange={set("leadTime")} min={0} max={30} />
          <NumberField {...t.settings.planning.maxBacklog} value={form.maxBacklog} onChange={set("maxBacklog")} step={5} min={0} />
          <NumberField {...t.settings.planning.capacity} value={form.capacity} onChange={set("capacity")} step={5} min={1} />
        </Group>

        <CollapsibleGroup title={t.settings.simulation.title} description={t.settings.simulation.description}>
          <NumberField {...t.settings.simulation.horizon} value={form.horizon} onChange={set("horizon")} step={30} min={1} />
          <NumberField {...t.settings.simulation.replications} value={form.replications} onChange={set("replications")} step={50} min={2} />
          <NumberField {...t.settings.simulation.seed} value={form.seed} onChange={set("seed")} min={0} />
        </CollapsibleGroup>

        <CsvDropzone
          onApply={(fit) =>
            onChange({
              demandType: fit.distribution_type,
              mu: Number(fit.mu.toFixed(2)),
              ...(fit.distribution_type === "negative_binomial"
                ? { variance: Number(fit.variance.toFixed(2)) }
                : {}),
            })
          }
        />

        <div>
          {errors.length > 0 && (
            <ul role="alert" className="mb-3 space-y-1 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
              {errors.map((e) => (
                <li key={e}>{formErrorText(e, t, f)}</li>
              ))}
            </ul>
          )}
          <Button
            variant="primary"
            className="h-11 w-full text-[13px]"
            onClick={onRun}
            loading={loading}
            disabled={errors.length > 0}
          >
            {!loading && <Play className="h-4 w-4" aria-hidden />}
            {loading ? t.settings.calculating : t.settings.calculate}
          </Button>
          <button
            type="button"
            onClick={() => onChange(DEFAULT_FORM)}
            className="mt-2 w-full text-center text-xs text-slate-500 hover:text-slate-700"
          >
            {t.settings.reset}
          </button>
        </div>

        <div className="border-t border-slate-100 pt-3 font-mono text-[10.5px] leading-relaxed text-slate-400">
          {t.settings.footer.method}: {t.settings.footer.methodValue}
          <br />
          {t.settings.footer.levels}: {form.maxBacklog + form.capacity + 1} · {t.settings.footer.days}: {form.horizon}
          <br />
          {t.settings.footer.last}: {lastRun ? f.time(lastRun) : t.settings.footer.example}
        </div>
      </div>
    </aside>
  );
}
