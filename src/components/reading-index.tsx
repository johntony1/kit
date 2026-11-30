/* Reading index: a long read with a small dark pill floating at the bottom. The pill says Index and
 * how far you have read, and the number keeps up as you scroll. Press it and the pill itself grows
 * up and out into the list of sections: the walls spread, the percent slides to the far edge, and
 * the sections blur in from the bottom one up while the page behind washes back. Pick a section and
 * the list folds back into the pill as the page glides there, the percent counting along with it.
 *
 *  SHEET        340 × 440, radius 16; title, 7 sections; fades out under the pill at the bottom
 *  PILL         36 tall, radius 18; lines icon, "Index", up/down chevron, percent badge (38 × 22)
 *  PANEL        264 × 264, radius 20; rows 30 tall, text dim, white under the pointer
 *
 *  OPEN      0ms   one value t 0 → 1 (spring .42s, bounce .12) drives it all:
 *                  width pill → 264, height 36 → 264, radius 18 → 20, anchored bottom left;
 *                  the footer eases 4px in from the walls; the badge slides to the right edge;
 *                  the page washes back (t × .55)
 *                  rows: each blurs in (blur 4 → 0, y 6 → 0) over its own slice of t,
 *                  the bottom row first, every row above .05 later
 *  PICK      0ms   t → 0 (spring .34s, no bounce), rows blur out top row first;
 *                  the page glides to the section (spring .9s, no bounce), percent follows live
 *  CLOSE           the footer, Escape or the washed page fold it back the same way
 *
 * t is a motion value, so every open or close can be turned mid flight and keeps its speed.
 * Keyboard: Tab to the pill, Enter opens it on the section you are reading, arrows move, Escape closes.
 * Reduced motion: no glide and no growth, it just opens and jumps. */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform, type MotionValue, type AnimationPlaybackControls } from "framer-motion";
import { play } from "../sound/sound";

/* ── sizes ─────────────────────────────────────────────── */
const W = 340, H = 440, INSET = 12;
const PILL_H = 36, OPEN_W = 264, ROW = 30, LIST_TOP = 10, FOOT_PAD = 4;
const OPEN_H = LIST_TOP + ROW * 7 + FOOT_PAD * 2 + PILL_H;
const BADGE_W = 38, BADGE_GAP = 10, BADGE_END = 7;

/* ── motion ────────────────────────────────────────────── */
const OPEN = { type: "spring", visualDuration: 0.42, bounce: 0.12 } as const;
const FOLD = { type: "spring", visualDuration: 0.34, bounce: 0 } as const;
const GLIDE = { type: "spring", visualDuration: 0.9, bounce: 0 } as const;
const ROW_START = 0.2, ROW_STEP = 0.05, ROW_SPAN = 0.45;

/* ── the read ──────────────────────────────────────────── */
const SECTIONS: { title: string; body: string[] }[] = [
  { title: "Start with intent", body: [
    "Every movement on a screen should answer a question the person already has: where did that come from, where did it go, what changed. Motion that answers nothing is noise, however pretty.",
    "Before you reach for a curve, write down what the animation explains. If you cannot say it in a sentence, leave it out.",
  ] },
  { title: "Ease out, never linear", body: [
    "Things in the world speed up and slow down. A linear move feels like a machine sliding on rails, so anything that enters should arrive fast and settle softly.",
    "Ease out for things that appear, ease in for things that leave, and ease in and out for things that move from one place to another while staying on screen.",
  ] },
  { title: "Springs over durations", body: [
    "A spring has no fixed length. It starts from wherever the thing is, at whatever speed it is going, and comes to rest when it is done.",
    "Give it a visual duration and a little bounce for things you touch, none for things that simply change.",
  ] },
  { title: "Make it interruptible", body: [
    "People change their minds halfway through. A menu that has to finish opening before it can close feels stuck, so every motion should be able to turn around mid flight.",
    "Drive the whole piece from one value and the reversal comes for free.",
  ] },
  { title: "Stagger the parts", body: [
    "Do not move a whole block at once. Split it into the pieces a reader would notice and let them arrive a beat apart, nearest first.",
    "Thirty to sixty milliseconds between rows is plenty. More than that and the list starts to feel slow.",
  ] },
  { title: "Respect reduced motion", body: [
    "Some people get dizzy from movement. When they ask for less, give them the end state straight away and keep only the fades that carry meaning.",
    "The interface should work just as well with every animation switched off.",
  ] },
  { title: "Closing", body: [
    "Good motion is mostly invisible. People rarely notice it, they only notice that the thing feels right.",
    "Tune it on the real screen, at the real size, and stop the moment it stops getting better.",
  ] },
];
const num = (i: number) => String(i + 1).padStart(2, "0");

/* ── icons, 16px ───────────────────────────────────────── */
const S = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const Lines = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M2.5 4.5h11M2.5 8h11" {...S} /><path d="M2.5 11.5h7" {...S} opacity={0.45} />
  </svg>
);
const UpDown = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
    <path d="M3.75 4.5 6 2.25 8.25 4.5M3.75 7.5 6 9.75 8.25 7.5" {...S} strokeWidth={1.3} />
  </svg>
);

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** one row of the list: blurs in over its own slice of t, the bottom row first */
function Row({ i, t, open, onPick, refFn }: { i: number; t: MotionValue<number>; open: boolean; onPick: (i: number) => void; refFn: (el: HTMLButtonElement | null) => void }) {
  const start = ROW_START + (SECTIONS.length - 1 - i) * ROW_STEP;
  const o = useTransform(t, (v) => clamp01((v - start) / ROW_SPAN));
  const filter = useTransform(o, (v) => `blur(${((1 - v) * 4).toFixed(2)}px)`);
  const y = useTransform(o, (v) => (1 - v) * 6);
  return (
    <motion.button ref={refFn} type="button" role="menuitem" tabIndex={open ? 0 : -1} className="ri-row" style={{ opacity: o, filter, y }} onClick={() => onPick(i)}
      onPointerEnter={() => play("tick", { vol: 0.12, gap: 70 })}>
      {num(i)}. {SECTIONS[i].title}
    </motion.button>
  );
}

export default function ReadingIndex({ size = "card" }: { size?: "card" | "big" }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const groupRef = useRef<HTMLSpanElement>(null);
  const footRef = useRef<HTMLButtonElement>(null);
  const secRefs = useRef<(HTMLElement | null)[]>([]);
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const glide = useRef<AnimationPlaybackControls | null>(null);
  const reduce = !!useReducedMotion();

  const [scale, setScale] = useState(1);
  const [open, setOpen] = useState(false);
  const [pct, setPct] = useState(0);
  const [group, setGroup] = useState(84); // width of icon + Index + chevron, measured below

  const t = useMotionValue(0);
  const closedW = group + BADGE_GAP + BADGE_W + BADGE_END;
  const width = useTransform(t, (v) => lerp(closedW, OPEN_W, v));
  const height = useTransform(t, (v) => lerp(PILL_H, OPEN_H, v));
  const radius = useTransform(t, (v) => lerp(PILL_H / 2, 20, clamp01(v)));
  const footX = useTransform(t, (v) => FOOT_PAD * clamp01(v));
  const footY = useTransform(t, (v) => -FOOT_PAD * clamp01(v));
  const badgeX = useTransform(t, (v) => lerp(group + BADGE_GAP, OPEN_W - BADGE_W - BADGE_END - FOOT_PAD * 2, v));
  const wash = useTransform(t, (v) => clamp01(v) * 0.55);

  useLayoutEffect(() => {
    const root = rootRef.current!;
    const update = () => {
      const w = root.clientWidth, h = root.clientHeight;
      // leave the sheet room to breathe in its stage, like the other pieces
      const pad = size === "big" ? 120 : 48;
      if (w && h) setScale(Math.min(size === "big" ? 1.1 : 0.9, (w - pad) / W, (h - pad) / H));
    };
    const ro = new ResizeObserver(update); ro.observe(root); update();
    if (groupRef.current) setGroup(Math.ceil(groupRef.current.offsetWidth));
    return () => ro.disconnect();
  }, [size]);

  // the percent read, live
  useEffect(() => {
    const el = scroller.current!;
    let raf = 0;
    const read = () => {
      raf = 0;
      const max = el.scrollHeight - el.clientHeight;
      setPct(max > 0 ? Math.round((el.scrollTop / max) * 100) : 0);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(read); };
    // a hand on the page takes over from a glide
    const stop = () => { glide.current?.stop(); glide.current = null; };
    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("wheel", stop, { passive: true });
    el.addEventListener("touchstart", stop, { passive: true });
    read();
    return () => { el.removeEventListener("scroll", onScroll); el.removeEventListener("wheel", stop); el.removeEventListener("touchstart", stop); cancelAnimationFrame(raf); };
  }, []);

  const current = () => {
    const el = scroller.current!;
    let c = 0;
    secRefs.current.forEach((s, i) => { if (s && s.offsetTop <= el.scrollTop + 60) c = i; });
    return c;
  };

  const setT = (to: number) => {
    if (reduce) { t.set(to); return; }
    animate(t, to, to ? OPEN : FOLD);
  };

  const show = (focusRow: boolean) => {
    setOpen(true); setT(1); play("open", { vol: 0.6 });
    if (focusRow) requestAnimationFrame(() => rowRefs.current[current()]?.focus({ preventScroll: true }));
  };
  const hide = (refocus = false) => {
    setOpen(false); setT(0); play("close", { vol: 0.5 });
    if (refocus) footRef.current?.focus({ preventScroll: true });
  };

  const pick = (i: number) => {
    const el = scroller.current!, sec = secRefs.current[i];
    hide(true);
    if (!sec) return;
    const to = Math.min(el.scrollHeight - el.clientHeight, Math.max(0, sec.offsetTop - 22));
    glide.current?.stop();
    if (reduce) { el.scrollTop = to; return; }
    play("slide", { vol: 0.5 });
    glide.current = animate(el.scrollTop, to, { ...GLIDE, onUpdate: (v) => { el.scrollTop = v; } });
  };

  const onListKey = (e: React.KeyboardEvent) => {
    const rows = rowRefs.current, at = rows.findIndex((r) => r === document.activeElement);
    if (e.key === "Escape") { e.preventDefault(); hide(true); }
    else if (e.key === "ArrowDown") { e.preventDefault(); rows[Math.min(rows.length - 1, at + 1)]?.focus({ preventScroll: true }); }
    else if (e.key === "ArrowUp") { e.preventDefault(); rows[Math.max(0, at - 1)]?.focus({ preventScroll: true }); }
  };

  return (
    <div ref={rootRef} className="ri">
      <style>{CSS}</style>
      <div className="ri-stage" style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
        <div className="ri-sheet">
          <motion.div ref={scroller} className="ri-scroll" tabIndex={-1}
            initial={reduce ? false : { opacity: 0, filter: "blur(6px)" }} animate={{ opacity: 1, filter: "blur(0px)" }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}>
            <div className="ri-grid" aria-hidden="true" />
            <article className="ri-article">
              <h2 className="ri-title">Notes on motion</h2>
              <p className="ri-lede">Small rules for making an interface move like it means it: when to animate, which curve to use, and when to stop.</p>
              {SECTIONS.map((s, i) => (
                <section key={i} ref={(el) => { secRefs.current[i] = el; }} className="ri-sec" aria-labelledby={`ri-h${i}`}>
                  <h3 id={`ri-h${i}`}>{num(i)}. {s.title}</h3>
                  {s.body.map((p, k) => <p key={k}>{p}</p>)}
                </section>
              ))}
            </article>
          </motion.div>
          <div className="ri-fade" aria-hidden="true" />
          <motion.div className="ri-wash" style={{ opacity: wash, pointerEvents: open ? "auto" : "none" }} onClick={() => hide()} aria-hidden="true" />

          <motion.div className="ri-panel" data-open={open} style={{ width, height, borderRadius: radius }}
            onClick={open ? undefined : () => show(false)}>
            <div className="ri-inner">
              <div className="ri-list" role="menu" aria-label="Sections" aria-hidden={!open} onKeyDown={onListKey}>
                {SECTIONS.map((_, i) => (
                  <Row key={i} i={i} t={t} open={open} onPick={pick} refFn={(el) => { rowRefs.current[i] = el; }} />
                ))}
              </div>
              <motion.button ref={footRef} type="button" className="ri-foot" style={{ x: footX, y: footY }}
                aria-expanded={open} aria-label={`Index, ${pct}% read`}
                onClick={(e) => { e.stopPropagation(); if (open) hide(); else show(e.detail === 0); }}
                onKeyDown={(e) => { if (e.key === "Escape" && open) { e.preventDefault(); hide(); } }}>
                <span ref={groupRef} className="ri-group"><Lines /><span className="ri-label">Index</span><UpDown /></span>
                <motion.span className="ri-badge" style={{ x: badgeX }} aria-hidden="true">{pct}%</motion.span>
              </motion.button>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}

const CSS = `
.ri { position: absolute; inset: 0; overflow: hidden; font-family: var(--font, system-ui); -webkit-font-smoothing: antialiased;
  --ri-page: var(--k-surface); --ri-head: var(--k-text); --ri-body: var(--k-muted); --ri-grid: rgba(255,255,255,.04);
  --ri-wash: oklch(0.16 0.003 150); --ri-pill: oklch(0.1 0.002 150);
  --ri-pill-shadow: inset 0 0 0 1px rgba(255,255,255,.07), 0 1px 2px rgba(0,0,0,.5), 0 12px 32px -8px rgba(0,0,0,.6);
  --ri-row: oklch(0.66 0.004 150); --ri-row-hi: #fff; --ri-ink: #f2f4f2; --ri-badge: rgba(255,255,255,.13);
  --ri-sheet-shadow: var(--k-lift), 0 24px 48px -24px rgba(0,0,0,.7); }
:root[data-theme="light"] .ri {
  --ri-page: oklch(1 0 0); --ri-head: oklch(0.2 0.008 264); --ri-body: oklch(0.47 0.01 264); --ri-grid: oklch(0.22 0.008 264 / .05);
  --ri-wash: oklch(0.93 0.003 264); --ri-pill: oklch(0.17 0.006 264);
  --ri-pill-shadow: inset 0 0 0 1px rgba(255,255,255,.06), 0 1px 2px oklch(0.22 0.008 264 / .2), 0 12px 32px -8px oklch(0.22 0.008 264 / .35);
  --ri-row: oklch(0.7 0.006 264); --ri-badge: rgba(255,255,255,.16);
  --ri-sheet-shadow: var(--k-lift), 0 24px 48px -24px oklch(0.22 0.008 264 / .22); }
.ri-stage { position: absolute; left: 50%; top: 50%; width: ${W}px; height: ${H}px; transform-origin: center; }
.ri-sheet { position: absolute; inset: 0; border-radius: 16px; overflow: hidden; background: var(--ri-page); box-shadow: var(--ri-sheet-shadow); isolation: isolate; }
.ri-scroll { position: absolute; inset: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none; outline: none; }
.ri-scroll::-webkit-scrollbar { display: none; }
.ri-grid { position: absolute; left: 0; top: 0; width: 100%; height: 220px; pointer-events: none;
  background-image: linear-gradient(var(--ri-grid) 1px, transparent 1px), linear-gradient(90deg, var(--ri-grid) 1px, transparent 1px);
  background-size: 24px 24px; background-position: -1px -1px;
  mask-image: radial-gradient(120% 100% at 0% 0%, #000 0%, transparent 70%); -webkit-mask-image: radial-gradient(120% 100% at 0% 0%, #000 0%, transparent 70%); }
.ri-article { position: relative; padding: 44px 26px 120px; color: var(--ri-body); font-size: 12.5px; line-height: 1.6; letter-spacing: -0.003em; }
.ri-title { margin: 0 0 8px; color: var(--ri-head); font-size: 22px; line-height: 1.15; font-weight: 600; letter-spacing: -0.025em; text-wrap: balance; }
.ri-lede { margin: 0 0 30px; text-wrap: pretty; }
.ri-sec { padding-top: 6px; margin-bottom: 26px; }
.ri-sec h3 { margin: 0 0 8px; color: var(--ri-head); font-size: 15px; line-height: 1.25; font-weight: 600; letter-spacing: -0.018em; text-wrap: balance; }
.ri-sec p { margin: 0 0 10px; text-wrap: pretty; }
.ri-fade { position: absolute; left: 0; right: 0; bottom: 0; height: 84px; pointer-events: none;
  background: linear-gradient(to bottom, color-mix(in oklab, var(--ri-page) 0%, transparent), color-mix(in oklab, var(--ri-page) 72%, transparent) 55%, var(--ri-page)); }
.ri-wash { position: absolute; inset: 0; background: var(--ri-wash); }
.ri-panel { position: absolute; left: ${INSET}px; bottom: ${INSET}px; overflow: hidden; background: var(--ri-pill); box-shadow: var(--ri-pill-shadow);
  transform-origin: 0 100%; transition: scale 160ms cubic-bezier(0.16, 1, 0.3, 1); cursor: pointer; will-change: width, height; }
.ri-panel[data-open="true"] { cursor: default; }
.ri-panel[data-open="false"]:active { scale: .96; }
.ri-inner { position: absolute; left: 0; bottom: 0; width: ${OPEN_W}px; height: ${OPEN_H}px; }
.ri-list { position: absolute; left: 0; top: ${LIST_TOP}px; width: 100%; display: flex; flex-direction: column; padding: 0 ${FOOT_PAD}px; }
.ri-row { appearance: none; border: 0; background: transparent; height: ${ROW}px; padding: 0 13px; border-radius: 10px; text-align: left; cursor: pointer;
  color: var(--ri-row); font: 500 12.5px/1 var(--font, system-ui); letter-spacing: -0.01em; white-space: nowrap; font-variant-numeric: tabular-nums;
  transition: color 150ms ease; -webkit-tap-highlight-color: transparent; }
@media (hover: hover) { .ri-row:hover { color: var(--ri-row-hi); } }
.ri-row:focus-visible { color: var(--ri-row-hi); outline: none; background: rgba(255,255,255,.06); }
.ri-foot { appearance: none; border: 0; background: transparent; padding: 0; position: absolute; left: 0; bottom: 0; width: 100%; height: ${PILL_H}px;
  display: block; cursor: pointer; color: var(--ri-ink); border-radius: 18px; -webkit-tap-highlight-color: transparent; }
.ri-foot:focus-visible { outline: 2px solid #3fc06c; outline-offset: 2px; }
.ri-group { position: absolute; left: 0; top: 0; height: 100%; display: inline-flex; align-items: center; gap: 7px; padding-left: 13px; }
.ri-group svg:last-child { margin-left: -2px; opacity: .7; }
.ri-label { font: 500 13px/1 var(--font, system-ui); letter-spacing: -0.012em; }
.ri-badge { position: absolute; left: 0; top: ${(PILL_H - 22) / 2}px; width: ${BADGE_W}px; height: 22px; border-radius: 11px; display: grid; place-items: center;
  background: var(--ri-badge); font: 500 11px/1 var(--font, system-ui); letter-spacing: -0.01em; font-variant-numeric: tabular-nums; color: var(--ri-ink); }
@media (prefers-reduced-motion: reduce) { .ri-panel { transition: none; } }
`;
