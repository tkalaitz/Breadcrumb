import { sha256Hex } from "@breadcrumb/protocol";

const TTL_MS = 24 * 60 * 60 * 1000;

function normalize(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(/\s+/g, " ").trim();
}

/**
 * Remembers hashes (never the text) of what was copied or cut from this document,
 * so a later paste of the same text can be labeled as moving text within the document.
 */
export class CopyMemory {
  private readonly entries = new Map<string, number>();

  remember(text: string, now = Date.now()): void {
    const key = normalize(text);
    if (key) this.entries.set(sha256Hex(key), now);
  }

  has(text: string, now = Date.now()): boolean {
    const hash = sha256Hex(normalize(text));
    const at = this.entries.get(hash);
    if (at === undefined) return false;
    if (now - at > TTL_MS) {
      this.entries.delete(hash);
      return false;
    }
    return true;
  }
}
