import { sha256 } from "@noble/hashes/sha2.js";
import { concatBytes, fromHex, toHex, utf8 } from "./encoding";

const LEAF_PREFIX = Uint8Array.of(0x00);
const NODE_PREFIX = Uint8Array.of(0x01);

/** SHA-256(0x00 ‖ salt ‖ content). The domain prefix prevents a leaf from being passed off as an internal node. */
export function leafHash(saltHex: string, content: string): string {
  return toHex(sha256(concatBytes(LEAF_PREFIX, fromHex(saltHex), utf8(content))));
}

/** SHA-256(0x01 ‖ left ‖ right). */
export function nodeHash(leftHex: string, rightHex: string): string {
  return toHex(sha256(concatBytes(NODE_PREFIX, fromHex(leftHex), fromHex(rightHex))));
}

/** Root of a binary Merkle tree over leaf hashes. An unpaired node is promoted to the next level unchanged. */
export function merkleRoot(leaves: readonly string[]): string {
  if (leaves.length === 0) throw new Error("A Merkle tree needs at least one leaf");
  let level = [...leaves];
  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i]!;
      const right = level[i + 1];
      next.push(right === undefined ? left : nodeHash(left, right));
    }
    level = next;
  }
  return level[0]!;
}
