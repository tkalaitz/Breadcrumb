/**
 * Runs in the Google Docs page itself (the "MAIN" world), from document start.
 *
 * Docs paints its text onto canvas tiles, so the page has no text nodes to search. This script notes each line of text
 * as Docs paints it (the text, its font and where it lands), which lets the side panel point at a passage: find it,
 * scroll to it, highlight it and draw a line from it to the panel's edge. Nothing is stored or sent anywhere; the notes
 * live in memory and are replaced as Docs repaints.
 *
 * The isolated content script (content.ts) talks to this script with window.postMessage.
 */

import { emptyMap, learn, meetingHeight, type LineHeight, type ScreenMap } from "./meeting";

interface Run {
  text: string;
  font: string;
  /** Canvas pixels: where the run starts, its baseline, and where it ends. */
  x0: number;
  y0: number;
  x1: number;
}

interface Line {
  text: string;
  font: string;
  /** CSS px per font px for this line (canvas transform x CSS scale). */
  scale: number;
  left: number;
  base: number;
  size: number;
}

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

type PageRequest =
  | { type: "highlight"; id: number; quote: string; from: number; to: number; total: number; docsTab: string | null; at: LineHeight; tone?: "caution" | "paste" }
  | { type: "line"; at: LineHeight }
  | { type: "clear" };

const TILE = "kix-canvas-tile-content";
// Tells content.ts this script is running. A Doc opened before Breadcrumb was installed or updated doesn't have it.
document.documentElement.dataset.breadcrumbPainted = "1";
// The line and the underline, and the tint over the passage: mint for a paragraph, orange for a question (caution),
// yellow for a paste or block. The same colours as in the panel.
const TONES = {
  data: { line: "#37957c", tint: "rgba(91,207,176,.24)" },
  caution: { line: "#d9620f", tint: "rgba(242,140,56,.24)" },
  paste: { line: "#b38600", tint: "rgba(250,204,21,.3)" },
};
const runs = new Map<HTMLCanvasElement, Run[]>();

// ---------------------------------------------------------------------------
// Note what Docs paints
// ---------------------------------------------------------------------------

const proto = CanvasRenderingContext2D.prototype;
const fillText = proto.fillText;
const clearRect = proto.clearRect;

proto.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth?: number) {
  try {
    const canvas = this.canvas;
    if (canvas instanceof HTMLCanvasElement && canvas.classList.contains(TILE)) {
      const t = this.getTransform();
      const w = this.measureText(text).width;
      let list = runs.get(canvas);
      if (!list) runs.set(canvas, (list = []));
      list.push({ text: String(text), font: this.font, x0: t.a * x + t.c * y + t.e, y0: t.b * x + t.d * y + t.f, x1: t.a * (x + w) + t.c * y + t.e });
      if (active) schedule();
    }
  } catch {
    /* never get in Docs' way */
  }
  return maxWidth === undefined ? fillText.call(this, text, x, y) : fillText.call(this, text, x, y, maxWidth);
};

proto.clearRect = function (this: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  try {
    const canvas = this.canvas;
    // A clear of the whole tile starts a repaint: forget what was there.
    if (canvas instanceof HTMLCanvasElement && canvas.classList.contains(TILE) && x <= 0 && y <= 0 && w >= canvas.width / 2 && h >= canvas.height / 2) {
      runs.set(canvas, []);
    }
  } catch {
    /* never get in Docs' way */
  }
  return clearRect.call(this, x, y, w, h);
};

// ---------------------------------------------------------------------------
// Find a passage among the painted lines
// ---------------------------------------------------------------------------

const scratch = document.createElement("canvas").getContext("2d")!;
const INVISIBLE = /[​-‏‪-‮⁦-⁩]/g;
const WORD = /[\p{L}\p{N}]/u;

function paintedLines(): Line[] {
  const lines: Line[] = [];
  for (const [canvas, list] of runs) {
    if (!canvas.isConnected) {
      runs.delete(canvas);
      continue;
    }
    const r = canvas.getBoundingClientRect();
    if (!r.width || !canvas.width) continue;
    const k = r.width / canvas.width;
    for (const run of list) {
      scratch.font = run.font;
      const measured = scratch.measureText(run.text).width;
      if (!measured) continue;
      const scale = ((run.x1 - run.x0) / measured) * k;
      const px = parseFloat(/([\d.]+)px/.exec(run.font)?.[1] ?? "16");
      lines.push({ text: run.text.replace(INVISIBLE, ""), font: run.font, scale, left: r.left + run.x0 * k, base: r.top + run.y0 * k, size: px * scale });
    }
  }
  return lines.sort((a, b) => a.base - b.base || a.left - b.left);
}

/** Letters and digits only, lower-cased: bullets, spacing and punctuation differences don't stop a match. */
function normalize(text: string): string {
  let out = "";
  for (const ch of text.toLowerCase()) if (WORD.test(ch)) out += ch;
  return out;
}

interface Index {
  norm: string;
  /** For each normalized character: [line, character index in that line]. */
  at: [number, number][];
}

function indexLines(lines: Line[]): Index {
  let norm = "";
  const at: [number, number][] = [];
  lines.forEach((line, li) => {
    let i = 0;
    for (const ch of line.text) {
      const low = ch.toLowerCase();
      if (WORD.test(low)) {
        norm += low;
        at.push([li, i]);
      }
      i += ch.length;
    }
  });
  return { norm, at };
}

const KEY = 48;

/**
 * Where the passage is painted, as one rectangle per line. Matches a short key from the passage's start (or, if the
 * text there has changed, its middle or end), then extends the match as far as the painted text agrees.
 */
function locate(quote: string): Rect[] | null {
  const want = normalize(quote);
  if (want.length < 4) return null;
  const lines = paintedLines();
  const { norm, at } = indexLines(lines);
  const starts = [0, Math.max(0, Math.floor(want.length / 2) - KEY / 2), Math.max(0, want.length - KEY)];
  for (const s of starts) {
    const key = want.slice(s, s + KEY);
    const hit = norm.indexOf(key);
    if (hit < 0) continue;
    // Extend backwards and forwards while the painted text still matches the passage.
    let a = hit;
    let wi = s;
    while (a > 0 && wi > 0 && norm[a - 1] === want[wi - 1]) {
      a--;
      wi--;
    }
    let b = hit + key.length;
    let wj = s + key.length;
    while (b < norm.length && wj < want.length && norm[b] === want[wj]) {
      b++;
      wj++;
    }
    return rectsFor(lines, at[a]!, at[b - 1]!);
  }
  return null;
}

function rectsFor(lines: Line[], [l0, c0]: [number, number], [l1, c1]: [number, number]): Rect[] {
  const rects: Rect[] = [];
  for (let li = l0; li <= l1; li++) {
    const line = lines[li]!;
    const from = li === l0 ? c0 : 0;
    const to = li === l1 ? c1 + 1 : line.text.length;
    scratch.font = line.font;
    const before = scratch.measureText(line.text.slice(0, from)).width * line.scale;
    const width = scratch.measureText(line.text.slice(from, to)).width * line.scale;
    if (width > 0) rects.push({ left: line.left + before, top: line.base - line.size * 0.92, width, height: line.size * 1.24 });
  }
  return rects;
}

// ---------------------------------------------------------------------------
// Scroll to it
// ---------------------------------------------------------------------------

const scroller = () => document.querySelector<HTMLElement>(".kix-appview-editor");
const nextPaint = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 120))));

/** Docs paints only what is near the screen. Look where the passage should be, then nearby, a screen at a time. */
async function find(quote: string, ratio: number): Promise<Rect[] | null> {
  // Almost no letters (a paste whose words are all gone, say): nothing to look for, so don't scroll the Doc around.
  if (normalize(quote).length < 4) return null;
  const found = locate(quote);
  if (found) return found;
  const el = scroller();
  if (!el) return null;
  const start = el.scrollTop;
  const max = el.scrollHeight - el.clientHeight;
  const estimate = Math.max(0, Math.min(max, ratio * max));
  const step = el.clientHeight * 0.8;
  for (let i = 0; i <= 14; i++) {
    const offset = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * step;
    const top = estimate + offset;
    if (top < -step || top > max + step) continue;
    el.scrollTop = Math.max(0, Math.min(max, top));
    await nextPaint();
    const rects = locate(quote);
    if (rects) return rects;
  }
  el.scrollTop = start;
  return null;
}

/** Scroll only if the passage isn't comfortably on screen: then put its first line about a third of the way down. */
async function bringIntoView(quote: string, rects: Rect[]): Promise<Rect[]> {
  const el = scroller();
  const first = rects[0]!;
  const last = rects[rects.length - 1]!;
  if (!el || (first.top > innerHeight * 0.1 && last.top + last.height < innerHeight * 0.9)) return rects;
  el.scrollTop += first.top - innerHeight * 0.3;
  await nextPaint();
  return locate(quote) ?? rects;
}

// ---------------------------------------------------------------------------
// Where the two halves of the line meet
// ---------------------------------------------------------------------------

let pageMap: ScreenMap = emptyMap;

/** Real pointer movement over the Doc tells the page where it sits on the screen (see meeting.ts). */
function onPointer(e: PointerEvent): void {
  const next = learn(pageMap, e.clientY, e.screenY, e.type === "pointerdown" || e.movementX !== 0 || e.movementY !== 0);
  if (next === pageMap) return;
  pageMap = next;
  if (active) schedule();
}
addEventListener("pointermove", onPointer, { capture: true, passive: true });
addEventListener("pointerdown", onPointer, { capture: true, passive: true });

// ---------------------------------------------------------------------------
// Draw
// ---------------------------------------------------------------------------

const SVG = "http://www.w3.org/2000/svg";

interface Highlight {
  quote: string;
  at: LineHeight;
  layer: HTMLElement;
  marks: HTMLElement;
  svg: SVGSVGElement;
  path: SVGPathElement;
  dot: SVGCircleElement;
  frame: number;
}
let active: Highlight | null = null;

function el<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

function open(quote: string, at: LineHeight, tone: string): Highlight {
  // A colour this copy doesn't know (a newer panel talking to an older page) falls back to mint rather than failing.
  const { line, tint } = TONES[tone as keyof typeof TONES] ?? TONES.data;
  const layer = document.createElement("div");
  layer.setAttribute("data-breadcrumb", "highlight");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483646";
  const style = document.createElement("style");
  style.textContent = `
    [data-breadcrumb] .bc-mark { position: fixed; box-sizing: border-box; background: ${tint}; border-bottom: 2px solid ${line}; border-radius: 2px 2px 0 0; }
    /* The line grows out of the panel: the panel draws its half first (about 160ms), then this half runs from the
       window's edge to the passage, and the passage lights up as the line arrives. */
    @media (prefers-reduced-motion: no-preference) {
      [data-breadcrumb] path { stroke-dasharray: var(--len); stroke-dashoffset: var(--len); animation: bc-draw 340ms 140ms ease-out forwards; }
      [data-breadcrumb] circle { animation: bc-fade 120ms 460ms ease-out backwards; }
      [data-breadcrumb] .bc-marks { animation: bc-fade 220ms 420ms ease-out backwards; }
    }
    @keyframes bc-draw { to { stroke-dashoffset: 0; } }
    @keyframes bc-fade { from { opacity: 0; } }`;
  const marks = document.createElement("div");
  marks.className = "bc-marks";
  const svg = el("svg", { width: "100%", height: "100%" });
  svg.style.cssText = "position:fixed;inset:0;overflow:visible";
  const path = el("path", { fill: "none", stroke: line, "stroke-width": "1.5", "stroke-linecap": "round" });
  const dot = el("circle", { r: "3", fill: line });
  svg.append(path, dot);
  layer.append(style, marks, svg);
  document.documentElement.appendChild(layer);
  return { quote, at, layer, marks, svg, path, dot, frame: 0 };
}

function draw(h: Highlight, rects: Rect[] | null): void {
  // Scrolled out of the painted area: hide until it comes back.
  h.layer.style.visibility = rects?.length ? "visible" : "hidden";
  if (!rects?.length) return;
  while (h.marks.children.length > rects.length) h.marks.lastChild!.remove();
  rects.forEach((r, i) => {
    const mark = (h.marks.children[i] as HTMLElement | undefined) ?? h.marks.appendChild(document.createElement("div"));
    mark.className = "bc-mark";
    mark.style.left = `${r.left - 2}px`;
    mark.style.top = `${r.top}px`;
    mark.style.width = `${r.width + 4}px`;
    mark.style.height = `${r.height}px`;
  });
  // Between the end of the passage's first line and the right edge, at the height of the item in the panel. The path
  // starts at the edge, so it draws from the panel toward the passage.
  const first = rects[0]!;
  const ex = document.documentElement.clientWidth;
  // In a narrow window the passage can run past the right edge: start the line inside the window, not behind it.
  const sx = Math.min(Math.max(...rects.map((r) => r.left + r.width)) + 6, ex - 24);
  const sy = first.top + first.height / 2;
  const ey = Math.max(4, Math.min(innerHeight - 4, meetingHeight(h.at, pageMap, { innerHeight, devicePixelRatio })));
  const bend = sx + Math.max(0, ex - sx) * 0.55;
  h.path.setAttribute("d", `M${ex},${ey} C${bend},${ey} ${bend},${sy} ${sx},${sy}`);
  h.dot.setAttribute("cx", String(sx));
  h.dot.setAttribute("cy", String(sy));
  // The draw-in animation dashes the line to its length. The line changes length as the Doc scrolls, so measure it
  // every time: a dash measured once leaves a gap at the end of a longer line.
  h.path.style.setProperty("--len", String(Math.ceil(h.path.getTotalLength())));
}

/** Redraw on the next frame: after a scroll, a resize, a repaint by Docs, or a move in the panel. */
function schedule(): void {
  if (!active || active.frame) return;
  active.frame = requestAnimationFrame(() => {
    if (!active) return;
    active.frame = 0;
    draw(active, locate(active.quote));
  });
}

addEventListener("scroll", schedule, true);
addEventListener("resize", schedule);

function clear(notify: boolean): void {
  if (!active) return;
  cancelAnimationFrame(active.frame);
  active.layer.remove();
  active = null;
  if (notify) post({ __bc: "event", type: "cleared" });
}

// ---------------------------------------------------------------------------
// Talk to content.ts
// ---------------------------------------------------------------------------

function post(message: object): void {
  window.postMessage(message, location.origin);
}

/** Docs tabs: "t.0" is the first tab, which a URL without ?tab= also shows. */
function showsTab(docsTab: string | null): boolean {
  if (!docsTab) return true;
  const shown = new URL(location.href).searchParams.get("tab");
  return (shown ?? "t.0") === docsTab;
}

async function handle(req: PageRequest): Promise<void> {
  if (req.type === "clear") return clear(false);
  if (req.type === "line") {
    if (active) {
      active.at = req.at;
      schedule();
    }
    return;
  }
  clear(false);
  if (!showsTab(req.docsTab)) return post({ __bc: "result", id: req.id, found: false, reason: "other-tab" });
  const rects = await find(req.quote, req.total ? req.from / req.total : 0);
  if (!rects) return post({ __bc: "result", id: req.id, found: false, reason: "missing" });
  await bringIntoView(req.quote, rects);
  active = open(req.quote, req.at, req.tone ?? "data");
  draw(active, locate(req.quote));
  post({ __bc: "result", id: req.id, found: true });
}

window.addEventListener("message", (e) => {
  if (e.source !== window || !e.data || e.data.__bc !== "request") return;
  const req = e.data.req as PageRequest;
  // An error here usually means this page runs an older copy of Breadcrumb than the panel: say so, rather than
  // leaving the panel to time out with "cannot find this passage".
  handle(req).catch(() => {
    if (req.type === "highlight") post({ __bc: "result", id: req.id, found: false, reason: "reload" });
  });
});

// Escape, or a click in the Doc, puts the highlight away. The panel is told, so it can deselect its item.
addEventListener("keydown", (e) => e.key === "Escape" && clear(true), true);
addEventListener("mousedown", () => clear(true), true);

