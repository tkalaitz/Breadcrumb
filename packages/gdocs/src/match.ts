import { sha256 } from "@noble/hashes/sha2.js";

/** Collapses whitespace and Docs' structural characters, so clipboard text and the text Docs inserts compare equal. */
export function normalizeForMatch(text: string): string {
  return text.replace(/[\u0000-\u001f\s]+/g, " ").trim();
}

/**
 * Hash used to match a live paste/IME signal to the revision that inserted the same text.
 * Kept dependency-light: the content script bundles this file alone.
 */
export function matchHash(text: string): string {
  let hex = "";
  for (const b of sha256(new TextEncoder().encode(normalizeForMatch(text)))) hex += b.toString(16).padStart(2, "0");
  return hex;
}
