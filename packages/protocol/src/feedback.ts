import { z } from "zod";
import { canonicalize } from "./jcs";
import { FeedbackSchema, type Feedback, type UnsignedFeedback } from "./schema";
import { signMessage, verifyMessage } from "./signing";

export async function signFeedback(unsigned: UnsignedFeedback, privateKey: CryptoKey): Promise<Feedback> {
  const signature = await signMessage(privateKey, canonicalize(unsigned));
  return { ...unsigned, signature };
}

export type FeedbackVerification =
  | { ok: true; feedback: Feedback }
  | { ok: false; reason: string; feedback?: Feedback };

export async function verifyFeedback(input: unknown, expectedBundleRoot?: string): Promise<FeedbackVerification> {
  const parsed = FeedbackSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: `This file is not valid Breadcrumb feedback.\n${z.prettifyError(parsed.error)}` };
  const { signature, ...unsigned } = parsed.data;
  const feedback = parsed.data;
  if (expectedBundleRoot && feedback.bundleRoot !== expectedBundleRoot) {
    return { ok: false, reason: "This feedback is for a different submission.", feedback };
  }
  const valid = await verifyMessage(feedback.reviewer.publicKeyJwk, canonicalize(unsigned), signature);
  return valid ? { ok: true, feedback } : { ok: false, reason: "The feedback's signature doesn't match its contents.", feedback };
}
