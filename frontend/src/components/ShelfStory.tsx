import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/context";

const JARS = 12;
// jars still full in each scene: a full shelf, half, at the limit, filled again
const FULL = [12, 7, 3, 12];
const LIMIT_SCENE = 2;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const between = (values: number[], pos: number) => {
  const from = Math.floor(pos);
  const to = Math.min(from + 1, values.length - 1);
  return values[from] + (values[to] - values[from]) * (pos - from);
};

/**
 * Four scenes told by one shelf: it empties as you scroll, reaches the limit and is filled again. Everything follows
 * the scroll position, and the page comes to rest on a whole scene (`.snap-story` in index.css).
 */
export function ShelfStory() {
  const { t } = useI18n();
  const scenes = t.orders.story;
  // where we are in the story: 0 is the first scene, 1.5 half way between the second and the third
  const [pos, setPos] = useState(0);
  const refs = useRef<(HTMLLIElement | null)[]>([]);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const items = refs.current.filter((el): el is HTMLLIElement => !!el);
      // on a narrow screen the shelf stays on top and the texts pass under it
      const wide = typeof window.matchMedia !== "function" || window.matchMedia("(min-width: 1024px)").matches;
      const edge = wide ? 0 : (stage.current?.offsetHeight ?? 0);
      for (const el of items) {
        el.style.scrollMarginTop = `${edge}px`;
        el.style.minHeight = wide ? "" : `calc(100svh - ${edge}px)`;
      }
      const boxes = items.map((el) => el.getBoundingClientRect());
      if (!boxes.length || !boxes[0].height) return;
      let from = 0;
      while (from < boxes.length - 1 && boxes[from + 1].top - edge <= 1) from++;
      const to = Math.min(from + 1, boxes.length - 1);
      const span = boxes[to].top - boxes[from].top;
      const raw = span > 0 ? clamp((edge - boxes[from].top) / span) : 0;
      const step = clamp((raw - 0.1) / 0.8);
      setPos(from + step * step * (3 - 2 * step));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, []);

  const full = between(FULL, pos);
  // 1 on the limit scene, 0 a whole scene away from it
  const low = clamp(1 - Math.abs(pos - LIMIT_SCENE));
  const background = `color-mix(in srgb, #3a201c ${Math.round(low * 100)}%, #1f3a30)`;
  return (
    <section id="story" style={{ background }}>
      <div className="mx-auto w-full max-w-[1100px] gap-x-12 px-4 lg:grid lg:grid-cols-[1.1fr_1fr]">
        <div
          ref={stage}
          className="sticky top-0 z-10 flex flex-col justify-center self-start py-6 lg:h-screen"
          style={{ background }}
        >
          <p aria-hidden className="mb-4 flex items-baseline gap-3 font-serif">
            <span className="text-6xl italic leading-none sm:text-8xl">{Math.round(full)}</span>
            <span className="text-xl text-[#f7f5ee]/80">{t.orders.jarsLeft}</span>
          </p>
          <div aria-hidden className="grid grid-cols-6 gap-x-3 gap-y-5 border-b-8 border-[#8a6a45] pb-2">
            {Array.from({ length: JARS }, (_, i) => (
              <div key={i} className="flex flex-col items-center">
                <span className="h-2.5 w-3/5 rounded-sm bg-[#e3cf96]" />
                <span className="relative block h-16 w-full overflow-hidden rounded-b-lg rounded-t-xl border-2 border-[#f7f5ee]/70 sm:h-24">
                  <span
                    className="absolute inset-x-0 bottom-0 bg-[#e3cf96]"
                    style={{ height: `${clamp(full - i) * 72}%` }}
                  />
                </span>
              </div>
            ))}
          </div>
          {/* the order slip appears when the limit is reached; its space is always kept */}
          <p
            aria-hidden
            className="mt-5 self-start border border-dashed border-[#e3cf96] px-4 py-2 font-serif text-2xl italic text-[#e3cf96]"
            style={{ opacity: low, transform: `translateY(${(1 - low) * 12}px) rotate(${-2 * low}deg)` }}
          >
            {t.orders.slip(JARS - FULL[LIMIT_SCENE])}
          </p>
        </div>
        <ol>
          {scenes.map((s, i) => (
            <li
              key={s.title}
              ref={(el) => {
                refs.current[i] = el;
              }}
              data-snap
              className="flex min-h-[55vh] flex-col justify-center gap-3 py-10 lg:min-h-screen"
              style={{ opacity: Math.max(0.15, 1 - Math.abs(pos - i) * 1.2) }}
            >
              <p className="text-xs font-semibold uppercase tracking-[0.4em]">{s.day}</p>
              <h3 className="text-4xl italic sm:text-6xl">{s.title}</h3>
              <p className="max-w-sm text-lg text-[#f7f5ee]/85">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
