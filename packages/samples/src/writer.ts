import { applyEvent, type EditEvent, type Source } from "@breadcrumb/protocol";

/** Small deterministic PRNG so sample histories are identical on every run. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Simulates a writer producing a realistic event log: per-keystroke typing with pauses and the
 * occasional corrected typo, selection deletes, pastes, dictation phrases, IME commits and autocorrect.
 */
export class Writer {
  text = "";
  readonly events: EditEvent[] = [];
  private seq = 0;
  private t = 0;
  private readonly rand: () => number;

  constructor(seed: number) {
    this.rand = mulberry32(seed);
  }

  /** Begin a new session at a wall-clock time. */
  sessionAt(iso: string): this {
    const at = Date.parse(iso);
    if (!(at > this.t)) throw new Error(`Session at ${iso} would start before the previous edit`);
    this.t = at;
    return this;
  }

  get lastSeq(): number {
    return this.seq - 1;
  }

  private between(min: number, max: number): number {
    return min + Math.floor(this.rand() * (max - min));
  }

  private emit(pos: number, del: number, ins: string, src: Source): number {
    const e: EditEvent = { v: 1, seq: this.seq++, t: this.t, pos, del, ins, src };
    this.text = applyEvent(this.text, e);
    this.events.push(e);
    return e.seq;
  }

  find(needle: string): number {
    const i = this.text.indexOf(needle);
    if (i < 0) throw new Error(`Sample script error: "${needle}" not found in the current text`);
    if (this.text.indexOf(needle, i + 1) >= 0) throw new Error(`Sample script error: "${needle}" is ambiguous`);
    return i;
  }

  typeAt(pos: number, s: string, { typos = true } = {}): this {
    let p = pos;
    for (const ch of s) {
      this.t += this.between(70, 230);
      if (typos && /[a-z]/.test(ch) && this.rand() < 0.025) {
        const wrong = String.fromCharCode(ch === "z" ? 97 : ch.charCodeAt(0) + 1);
        this.emit(p, 0, wrong, "typed");
        this.t += this.between(150, 450);
        this.emit(p, 1, "", "delete");
        this.t += this.between(80, 220);
      }
      this.emit(p, 0, ch, "typed");
      p += ch.length;
      if (/[.!?]/.test(ch)) this.t += this.between(3_000, 25_000);
      else if (ch === "\n") this.t += this.between(10_000, 60_000);
      else if (ch === " " && this.rand() < 0.04) this.t += this.between(1_500, 8_000);
    }
    return this;
  }

  type(s: string, options?: { typos?: boolean }): this {
    return this.typeAt(this.text.length, s, options);
  }

  typeAfter(anchor: string, s: string): this {
    return this.typeAt(this.find(anchor) + anchor.length, s);
  }

  /** Select text and delete it in one edit (or with Backspace, one character at a time, for short runs). */
  deleteText(needle: string, { backspace = false } = {}): this {
    const pos = this.find(needle);
    this.t += this.between(800, 4_000);
    if (backspace) {
      for (let i = needle.length - 1; i >= 0; i--) {
        this.emit(pos + i, 1, "", "delete");
        this.t += this.between(60, 140);
      }
    } else {
      this.emit(pos, needle.length, "", "delete");
    }
    return this;
  }

  replace(needle: string, replacement: string, options?: { backspace?: boolean }): this {
    const pos = this.find(needle);
    this.deleteText(needle, options);
    return this.typeAt(pos, replacement);
  }

  /** Paste at a position. Returns the event's sequence number (for annotations). */
  pasteAt(pos: number, s: string, src: "paste-external" | "paste-internal" = "paste-external"): number {
    this.t += this.between(1_000, 5_000);
    return this.emit(pos, 0, s, src);
  }

  paste(s: string, src?: "paste-external" | "paste-internal"): number {
    return this.pasteAt(this.text.length, s, src);
  }

  pasteAfter(anchor: string, s: string, src?: "paste-external" | "paste-internal"): number {
    return this.pasteAt(this.find(anchor) + anchor.length, s, src);
  }

  /** Dictate text as phrase-sized bursts. Returns the [first, last] sequence numbers. */
  dictate(s: string, src: "dictation" | "burst" = "dictation"): [number, number] {
    const words = s.match(/\S+\s*/g) ?? [];
    const first = this.seq;
    let p = this.text.length;
    for (let i = 0; i < words.length; ) {
      const n = this.between(3, 10);
      const phrase = words.slice(i, i + n).join("");
      i += n;
      this.t += this.between(1_500, 4_500);
      this.emit(p, 0, phrase, src);
      p += phrase.length;
    }
    return [first, this.seq - 1];
  }

  autocorrect(wrong: string, right: string): this {
    const pos = this.find(wrong);
    this.t += this.between(40, 150);
    this.emit(pos, wrong.length, right, "autocorrect");
    return this;
  }

  /** Characters committed through an input method editor, one composition at a time. */
  ime(s: string): this {
    let p = this.text.length;
    for (const ch of s) {
      this.t += this.between(300, 900);
      this.emit(p, 0, ch, "ime");
      p += ch.length;
    }
    return this;
  }

  /** Wall-clock time of the last edit. */
  get now(): number {
    return this.t;
  }
}
