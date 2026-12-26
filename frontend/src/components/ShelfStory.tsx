import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/context";
import { cn } from "@/lib/utils";

const JARS = 12;
// jars still full in each scene: a full shelf, half, at the limit, filled again
const FULL = [12, 7, 3, 12];
const LIMIT_SCENE = 2;

/** Four scenes told by one shelf: it empties as you scroll, reaches the limit and is filled again. */
export function ShelfStory() {
  const { t } = useI18n();
  const scenes = t.orders.story;
  const [scene, setScene] = useState(0);
  const refs = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    if (typeof IntersectionObserver !== "function") return;
    // the scene crossing the middle of the screen is the one being told
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setScene(Number((e.target as HTMLElement).dataset.scene));
      },
      { rootMargin: "-60% 0px -35% 0px" },
    );
    refs.current.forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const low = scene === LIMIT_SCENE;
  return (
    <section id="story" className={cn("transition-colors duration-700", low ? "bg-[#3a201c]" : "bg-[#1f3a30]")}>
      <div className="mx-auto w-full max-w-[1100px] gap-x-12 px-4 lg:grid lg:grid-cols-[1.1fr_1fr]">
        <div
          className={cn(
            "sticky top-0 z-10 flex flex-col justify-center self-start py-6 transition-colors duration-700 lg:h-screen",
            low ? "bg-[#3a201c]" : "bg-[#1f3a30]",
          )}
        >
          <p aria-hidden className="mb-4 flex items-baseline gap-3 font-serif">
            <span className="text-6xl italic leading-none sm:text-8xl">{FULL[scene]}</span>
            <span className="text-xl text-[#f7f5ee]/80">{t.orders.jarsLeft}</span>
          </p>
          <div aria-hidden className="grid grid-cols-6 gap-x-3 gap-y-5 border-b-8 border-[#8a6a45] pb-2">
            {Array.from({ length: JARS }, (_, i) => (
              <div key={i} className="flex flex-col items-center">
                <span className="h-2.5 w-3/5 rounded-sm bg-[#e3cf96]" />
                <span className="relative block h-16 w-full overflow-hidden rounded-b-lg rounded-t-xl border-2 border-[#f7f5ee]/70 sm:h-24">
                  <span
                    className="absolute inset-x-0 bottom-0 bg-[#e3cf96] transition-[height] duration-700"
                    style={{ height: i < FULL[scene] ? "72%" : "0%", transitionDelay: `${i * 40}ms` }}
                  />
                </span>
              </div>
            ))}
          </div>
          {/* the order slip appears when the limit is reached; its space is always kept */}
          <p
            aria-hidden
            className={cn(
              "mt-5 self-start border border-dashed border-[#e3cf96] px-4 py-2 font-serif text-2xl italic text-[#e3cf96] transition-all duration-500",
              low ? "translate-y-0 -rotate-2 opacity-100" : "translate-y-3 opacity-0",
            )}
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
              data-scene={i}
              className={cn(
                "flex min-h-[55vh] flex-col justify-center gap-3 py-10 transition-opacity duration-500 lg:min-h-screen",
                i !== scene && "opacity-35",
              )}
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
