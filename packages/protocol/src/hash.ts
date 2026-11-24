import { sha256 } from "@noble/hashes/sha2.js";
import { toHex, utf8 } from "./encoding";

export function sha256Bytes(data: Uint8Array): Uint8Array {
  return sha256(data);
}

export function sha256Hex(data: Uint8Array | string): string {
  return toHex(sha256(typeof data === "string" ? utf8(data) : data));
}

/** Hash of a document's plain text. Text is NFC-normalized so equivalent Unicode spellings hash identically. */
export function textHash(text: string): string {
  return sha256Hex(text.normalize("NFC"));
}

export const EMPTY_TEXT_HASH = textHash("");
