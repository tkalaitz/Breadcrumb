import { fromBase64Url, toBase64Url, utf8 } from "./encoding";
import { sha256Hex } from "./hash";
import type { PublicKeyJwk } from "./schema";

export interface SigningKey {
  privateKey: CryptoKey;
  publicKeyJwk: PublicKeyJwk;
}

/** Generates an Ed25519 key pair. By default the private key is non-extractable, so it can be stored but never read out. */
export async function generateSigningKey(extractable = false): Promise<SigningKey> {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, extractable, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  if (!jwk.x) throw new Error("Exported public key has no x coordinate");
  return { privateKey: pair.privateKey, publicKeyJwk: { kty: "OKP", crv: "Ed25519", x: jwk.x } };
}

export async function signMessage(privateKey: CryptoKey, message: string): Promise<string> {
  const signature = await crypto.subtle.sign({ name: "Ed25519" }, privateKey, utf8(message));
  return toBase64Url(new Uint8Array(signature));
}

export async function verifyMessage(publicKeyJwk: PublicKeyJwk, message: string, signature: string): Promise<boolean> {
  try {
    const { kty, crv, x } = publicKeyJwk;
    const key = await crypto.subtle.importKey("jwk", { kty, crv, x }, { name: "Ed25519" }, false, ["verify"]);
    return await crypto.subtle.verify({ name: "Ed25519" }, key, fromBase64Url(signature), utf8(message));
  } catch {
    return false;
  }
}

/** Short, human-comparable identifier for a public key, e.g. "3f9a 0c12 77be 41d0". */
export function keyFingerprint(publicKeyJwk: PublicKeyJwk): string {
  return sha256Hex(publicKeyJwk.x).slice(0, 16).replace(/(.{4})(?!$)/g, "$1 ");
}
