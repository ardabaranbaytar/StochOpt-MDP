import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/context";

const SEEN = "stochopt.opening";
const LENGTH_MS = 2900; // matches the keyframes in index.css

/** Not for visitors who asked for less motion, have seen it in this tab, or already have their list. */
function wanted(): boolean {
  try {
    if (typeof matchMedia !== "function" || matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    return !sessionStorage.getItem(SEEN) && !localStorage.getItem("stochopt.list");
  } catch {
    return false;
  }
}

/** A short title sequence: black, a line, the name, then the picture behind it. */
export function Opening() {
  const { t } = useI18n();
  const [show, setShow] = useState(wanted);

  useEffect(() => {
    if (!show) return;
    try {
      sessionStorage.setItem(SEEN, "1");
    } catch {
      // without storage it simply plays again next time
    }
    const timer = setTimeout(() => setShow(false), LENGTH_MS);
    return () => clearTimeout(timer);
  }, [show]);

  if (!show) return null;
  return (
    <div className="opening fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-black px-6 text-center text-[#f7f5ee]">
      <p className="opening-line text-xs font-semibold uppercase tracking-[0.5em]">{t.orders.openingLine}</p>
      <p className="opening-title font-serif text-7xl font-medium italic sm:text-9xl">StochOpt</p>
      <button type="button" onClick={() => setShow(false)} className="absolute bottom-8 right-8 text-xs uppercase tracking-[0.3em] opacity-70 hover:opacity-100">
        {t.orders.skip}
      </button>
    </div>
  );
}
