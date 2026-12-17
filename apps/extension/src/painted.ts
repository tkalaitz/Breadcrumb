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
import { matchPassage } from "./passageMatch";
import { alignLines, docText, lineLetters, untypedPieces, type DocSource, type DocText } from "./docColours";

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
  /** A colour of its own, for a passage painted by where its text came from. */
  source?: Source;
}

type Source = "typed" | "paste-external" | "block" | "annotated" | "other";
type Part = { from: number; to: number; source: Source };

type PageRequest =
  | {
      type: "highlight";
      id: number;
      quote: string;
      from: number;
      to: number;
      total: number;
      docsTab: string | null;
      at: LineHeight;
      tone?: "caution" | "paste";
      parts?: Part[];
      landmarks?: { key: string; at: number }[];
    }
  | { type: "line"; at: LineHeight }
  | { type: "clear" }
  | { type: "sources"; docsTab: string | null; text: string; parts: Part[] }
  | { type: "sources-off" };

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
// By where the text came from, as in the panel's bars: typed mint, pasted yellow, added all at once pale yellow,
// labelled grey, anything else light grey.
const SOURCES: Record<Source, { line: string; tint: string }> = {
  typed: TONES.data,
  "paste-external": { line: "#b38600", tint: "rgba(250,204,21,.38)" },
  block: { line: "#d9a300", tint: "rgba(240,213,127,.34)" },
  annotated: { line: "#8a8a8a", tint: "rgba(150,150,150,.26)" },
  other: { line: "#8a8a8a", tint: "rgba(200,200,200,.3)" },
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
      if (colouring) scheduleColours();
    }
  } catch {
    /* never get in Docs' way */
  }
  return maxWidth === undefined ? fillText.call(this, text, x, y) : fillText.call(this, text, x, y, maxWidth);
};

proto.clearRect = function (this: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  try {
    const canvas = this.canvas;
    if (canvas instanceof HTMLCanvasElement && canvas.classList.contains(TILE)) {
      // A clear of the whole tile starts a repaint: forget what was there.
      if (x <= 0 && y <= 0 && w >= canvas.width / 2 && h >= canvas.height / 2) runs.set(canvas, []);
      else {
        // A smaller clear repaints a few lines, for example while the writer types: forget the text it wipes.
        const list = runs.get(canvas);
        if (list?.length) {
          const t = this.getTransform();
          const xs = [t.a * x + t.c * y + t.e, t.a * (x + w) + t.c * (y + h) + t.e];
          const ys = [t.b * x + t.d * y + t.f, t.b * (x + w) + t.d * (y + h) + t.f];
          const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
          runs.set(canvas, list.filter((r) => r.y0 < top || r.y0 > bottom || r.x1 <= left || r.x0 >= right));
        }
      }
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
      // Lower-casing can turn one character into two ("İ" into "i" and a combining dot): keep each letter of the
      // result, as normalize() does, and point every one back at the character it came from.
      for (const low of ch.toLowerCase()) {
        if (WORD.test(low)) {
          norm += low;
          at.push([li, i]);
        }
      }
      i += ch.length;
    }
  });
  return { norm, at };
}

/**
 * Where the passage is painted, as one rectangle per line. Finds the passage among the painted letters, in pieces when
 * the page draws something between its parts (a page break's footer and header, list numbers): see passageMatch.ts.
 */
function locate(quote: string, parts?: readonly Part[]): Rect[] | null {
  const want = normalize(quote);
  if (want.length < 4) return null;
  const lines = paintedLines();
  const { norm, at } = indexLines(lines);
  const segments = matchPassage(norm, want);
  if (!segments) return null;
  const whole = () => segments.flatMap((g) => rectsFor(lines, at[g.a]!, at[g.b - 1]!));
  if (!parts?.length) return whole();
  // Each piece in its own colour: where it starts and ends among the passage's letters, kept inside each match.
  const n = normalizedOffsets(quote);
  const rects = segments.flatMap((g) =>
    parts.flatMap((p) => {
      const ns = Math.max(n[p.from]!, g.wi);
      const ne = Math.min(n[p.to]!, g.wj);
      if (ne <= ns) return [];
      return rectsFor(lines, at[g.a + ns - g.wi]!, at[g.a + ne - 1 - g.wi]!).map((r) => ({ ...r, source: p.source }));
    }),
  );
  return rects.length ? rects : whole();
}

/** For each offset in `text` (and its end), how many of normalize()'s letters come before it. */
function normalizedOffsets(text: string): number[] {
  const out: number[] = [];
  let n = 0;
  let i = 0;
  for (const ch of text) {
    for (let k = 0; k < ch.length; k++) out[i + k] = n;
    for (const low of ch.toLowerCase()) if (WORD.test(low)) n++;
    i += ch.length;
  }
  out[i] = n;
  return out;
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

type Landmarks = readonly { key: string; at: number }[];

/** Where the screen is in the text: the painted landmark nearest the middle of the window, at its height in the Doc. */
function whereAmI(el: HTMLElement, marks: Landmarks): { at: number; docY: number } | null {
  if (!marks.length) return null;
  const lines = paintedLines();
  const { norm, at } = indexLines(lines);
  const top = el.getBoundingClientRect().top;
  let best: { at: number; docY: number; d: number } | null = null;
  for (const m of marks) {
    const i = norm.indexOf(m.key);
    if (i < 0) continue;
    const y = lines[at[i]![0]]!.base;
    const d = Math.abs(y - innerHeight / 2);
    if (!best || d < best.d) best = { at: m.at, docY: el.scrollTop + (y - top), d };
  }
  return best && { at: best.at, docY: best.docY };
}

/**
 * Docs paints only what is near the screen, so the page has to scroll to the passage before it can see it. With
 * landmarks, it reads where it is, works out how far the passage is, and jumps there, a few times at most. Without
 * them (or when none is painted), it falls back to the passage's share of the text and looks around that point.
 */
async function find(quote: string, from: number, total: number, marks: Landmarks): Promise<Rect[] | null> {
  // Almost no letters (a paste whose words are all gone, say): nothing to look for, so don't scroll the Doc around.
  if (normalize(quote).length < 4) return null;
  const found = locate(quote);
  if (found) return found;
  const el = scroller();
  if (!el) return null;
  const start = el.scrollTop;
  const max = el.scrollHeight - el.clientHeight;
  const clamp = (y: number) => Math.max(0, Math.min(max, y));
  // Page height for each character: first from the whole Doc, then from two landmarks that were seen.
  let perChar = el.scrollHeight / Math.max(1, total);
  let seen: { at: number; docY: number } | null = null;
  let guided = false;
  let target = clamp((from / Math.max(1, total)) * el.scrollHeight - el.clientHeight * 0.3);
  const step = el.clientHeight * 0.8;
  for (let i = 0; i < 10; i++) {
    const here = whereAmI(el, marks);
    if (here) {
      guided = true;
      if (seen && Math.abs(here.at - seen.at) > 200) perChar = Math.max(0.005, Math.abs((here.docY - seen.docY) / (here.at - seen.at)));
      seen = here;
      target = clamp(here.docY + (from - here.at) * perChar - el.clientHeight * 0.3);
    } else if (i > 0) {
      // Nothing to steer by: look a little either side of the last guess.
      target = clamp(target + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * step);
    }
    if (i > 0 && Math.abs(target - el.scrollTop) < 2) break; // already there, and the text isn't drawn as quoted
    el.scrollTop = target;
    await nextPaint();
    const rects = locate(quote);
    if (rects) return rects;
  }
  // Steered by landmarks, the Doc is now at the passage even if its text couldn't be matched exactly: stay there.
  if (!guided) el.scrollTop = start;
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
  parts: Part[] | undefined;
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

function open(quote: string, parts: Part[] | undefined, at: LineHeight, tone: string): Highlight {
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
  return { quote, parts, at, layer, marks, svg, path, dot, frame: 0 };
}

function draw(h: Highlight, rects: Rect[] | null): void {
  // Scrolled out of the painted area: hide until it comes back.
  h.layer.style.visibility = rects?.length ? "visible" : "hidden";
  if (!rects?.length) return;
  while (h.marks.children.length > rects.length) h.marks.lastChild!.remove();
  rects.forEach((r, i) => {
    const mark = (h.marks.children[i] as HTMLElement | undefined) ?? h.marks.appendChild(document.createElement("div"));
    mark.className = "bc-mark";
    const own = r.source ? SOURCES[r.source] : null;
    mark.style.background = own ? own.tint : "";
    mark.style.borderBottomColor = own ? own.line : "";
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
    draw(active, locate(active.quote, active.parts));
  });
}

addEventListener("scroll", schedule, true);
addEventListener("resize", schedule);

// ---------------------------------------------------------------------------
// Colour the whole Doc by where its text came from
// ---------------------------------------------------------------------------

/**
 * While the panel's switch is on, every painted line that is in the text gets its pieces that weren't typed tinted
 * and underlined, as in the report: solid for a paste seen here, dashed for text added all at once, dotted for the
 * rest. Typed text stays plain. It is redrawn as Docs repaints and scrolls, and it stays until the switch goes off.
 */
interface Colouring {
  docsTab: string | null;
  doc: DocText;
  layer: HTMLElement;
  frame: number;
}
let colouring: Colouring | null = null;

const UNDERLINE: Record<DocSource, string> = { "paste-external": "solid", block: "dashed", annotated: "dotted", other: "dotted" };

function startColours(docsTab: string | null, text: string, parts: readonly Part[]): void {
  const doc = docText(text, parts);
  if (colouring) {
    colouring.docsTab = docsTab;
    colouring.doc = doc;
  } else {
    const layer = document.createElement("div");
    layer.setAttribute("data-breadcrumb", "sources");
    layer.setAttribute("aria-hidden", "true");
    // Under the highlight of a single passage, which stays the one in front.
    layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483645";
    document.documentElement.appendChild(layer);
    colouring = { docsTab, doc, layer, frame: 0 };
  }
  scheduleColours();
}

function stopColours(): void {
  if (!colouring) return;
  cancelAnimationFrame(colouring.frame);
  colouring.layer.remove();
  colouring = null;
}

function scheduleColours(): void {
  if (!colouring || colouring.frame) return;
  colouring.frame = requestAnimationFrame(() => {
    if (!colouring) return;
    colouring.frame = 0;
    drawColours(colouring);
  });
}

function drawColours(c: Colouring): void {
  const rects: Rect[] = [];
  // The panel follows the Docs tab shown in the page, but a moment can pass between the reader switching tabs and the
  // panel sending the new tab's text: colour nothing in a tab whose text this isn't.
  if (showsTab(c.docsTab)) {
    const lines = paintedLines();
    const letters = lines.map((l) => lineLetters(l.text));
    const starts = alignLines(
      c.doc,
      letters.map((l) => l.norm),
    );
    starts.forEach((start, li) => {
      if (start < 0) return;
      const { norm, at } = letters[li]!;
      for (const p of untypedPieces(c.doc, start, norm.length)) {
        for (const r of rectsFor(lines, [li, at[p.a]!], [li, at[p.b - 1]!])) rects.push({ ...r, source: p.source });
      }
    });
  }
  const marks = c.layer.children;
  while (marks.length > rects.length) c.layer.lastChild!.remove();
  rects.forEach((r, i) => {
    const mark = (marks[i] as HTMLElement | undefined) ?? c.layer.appendChild(document.createElement("div"));
    const { line, tint } = SOURCES[r.source ?? "other"];
    mark.style.cssText = `position:fixed;box-sizing:border-box;left:${r.left - 1}px;top:${r.top}px;width:${r.width + 2}px;height:${r.height}px;background:${tint};border-bottom:2px ${UNDERLINE[r.source as DocSource] ?? "dotted"} ${line}`;
  });
}

addEventListener("scroll", scheduleColours, true);
addEventListener("resize", scheduleColours);
// Switching Docs tabs changes the URL without loading a new page.
addEventListener("popstate", scheduleColours);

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

/** Counts highlight requests and clears. A search that finishes after a newer one started shows nothing. */
let latest = 0;

async function handle(req: PageRequest): Promise<void> {
  if (req.type === "line") {
    if (active) {
      active.at = req.at;
      schedule();
    }
    return;
  }
  if (req.type === "sources") return startColours(req.docsTab, req.text, req.parts);
  if (req.type === "sources-off") return stopColours();
  const mine = ++latest;
  clear(false);
  if (req.type === "clear") return;
  if (!showsTab(req.docsTab)) return post({ __bc: "result", id: req.id, found: false, reason: "other-tab" });
  const rects = await find(req.quote, req.from, req.total, req.landmarks ?? []);
  if (mine !== latest) return post({ __bc: "result", id: req.id, found: false, reason: "superseded" });
  if (!rects) return post({ __bc: "result", id: req.id, found: false, reason: "missing" });
  await bringIntoView(req.quote, rects);
  if (mine !== latest) return post({ __bc: "result", id: req.id, found: false, reason: "superseded" });
  active = open(req.quote, req.parts, req.at, req.tone ?? "data");
  draw(active, locate(req.quote, req.parts));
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
// A search still under way stops too.
const putAway = () => {
  latest++;
  clear(true);
};
addEventListener("keydown", (e) => e.key === "Escape" && putAway(), true);
addEventListener("mousedown", putAway, true);

