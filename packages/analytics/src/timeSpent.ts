import type { Source } from "@breadcrumb/protocol";

/**
 * Where the writing time went: for each character of the resulting text, the writing time spent on it, and the time
 * spent on text that was later deleted. The two add up to the total writing time (pacing's `totalActiveMs`).
 */
export interface TimeSpent {
  /** Writing time per character of the resulting text, ms. Add up a range to get the time spent on that part. */
  perChar: Float64Array;
  /** Writing time spent on text that is no longer in the Doc, ms. */
  onDeletedMs: number;
}

/** Text shorter than this is too common to tell where it came back from (the same rule as moves in authorship.ts). */
const RESTORE_MIN_CHARS = 12;
/** How many recent deletions to remember, in case their text comes back. */
const RECENT_CUTS = 20;
/** Edits that can bring deleted text back: a move within the draft, and undo or redo. */
const RESTORES: ReadonlySet<Source> = new Set(["paste-internal", "undo", "redo"]);

/**
 * Follows writing time through the history, one edit at a time. Each edit's time is the pause before it (when the pause
 * is shorter than 2 minutes, as for writing time), and it goes to the text the edit added. An edit that only deletes
 * gives its time to the text just before the deletion: deleting is work on that part of the Doc. Deleted text takes
 * its time with it to `onDeletedMs`, and brings it back if it returns (cut and pasted, or undone).
 */
export class TimeLog {
  private buf = new Float64Array(1024);
  private len = 0;
  private deleted = 0;
  private cuts: { text: string; times: Float64Array }[] = [];

  /**
   * Applies one edit: `del` characters at `pos` replaced by `insLen` new ones, with `ms` of writing time. `deletedText`
   * (when known) and `ins` let deleted text that comes back keep its time.
   */
  apply(pos: number, del: number, insLen: number, ms: number, opts: { deletedText?: string; ins?: string; src?: Source } = {}): void {
    if (del) {
      const gone = this.buf.slice(pos, pos + del);
      this.deleted += sum(gone);
      if (opts.deletedText !== undefined && del >= RESTORE_MIN_CHARS) {
        this.cuts.push({ text: opts.deletedText, times: gone });
        if (this.cuts.length > RECENT_CUTS) this.cuts.shift();
      }
    }
    // Deleted text that comes back: the pasted text is part of a recent cut, or a whole cut is part of the pasted text.
    let restored: { at: number; times: Float64Array } | null = null;
    if (opts.ins && opts.src && RESTORES.has(opts.src) && insLen >= RESTORE_MIN_CHARS) {
      for (let i = this.cuts.length - 1; i >= 0; i--) {
        const cut = this.cuts[i]!;
        const inCut = cut.text.indexOf(opts.ins);
        const inIns = inCut < 0 ? opts.ins.indexOf(cut.text) : -1;
        if (inCut < 0 && inIns < 0) continue;
        restored = inCut >= 0 ? { at: 0, times: cut.times.slice(inCut, inCut + insLen) } : { at: inIns, times: cut.times };
        this.deleted -= sum(restored.times);
        // Its time is back in the text: it can't come back a second time.
        this.cuts.splice(i, 1);
        break;
      }
    }

    const next = this.len - del + insLen;
    if (next > this.buf.length) {
      const grown = new Float64Array(Math.max(next, this.buf.length * 2));
      grown.set(this.buf.subarray(0, this.len));
      this.buf = grown;
    }
    this.buf.copyWithin(pos + insLen, pos + del, this.len);
    this.buf.fill(0, pos, pos + insLen);
    if (restored) this.buf.set(restored.times, pos + restored.at);
    this.len = next;

    if (!ms) return;
    if (insLen) {
      const each = ms / insLen;
      for (let i = pos; i < pos + insLen; i++) this.buf[i]! += each;
    } else if (this.len) {
      this.buf[Math.min(Math.max(pos - 1, 0), this.len - 1)]! += ms;
    } else {
      this.deleted += ms;
    }
  }

  result(): TimeSpent {
    return { perChar: this.buf.slice(0, this.len), onDeletedMs: Math.max(0, this.deleted) };
  }
}

function sum(a: Float64Array): number {
  let n = 0;
  for (const x of a) n += x;
  return n;
}

/** The writing time spent on [from, to) of the resulting text, ms. */
export function timeOn(spent: TimeSpent, from: number, to: number): number {
  return sum(spent.perChar.subarray(Math.max(0, from), Math.min(spent.perChar.length, to)));
}
