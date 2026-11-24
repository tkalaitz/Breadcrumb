import { generateSigningKey, seal, type Assignment, type Bundle, type PrivateRecord } from "@breadcrumb/protocol";
import { DEMO_ASSIGNMENT } from "./assignment";
import { SAMPLE_SCRIPTS, type SampleScript } from "./scripts";

export { DEMO_ASSIGNMENT } from "./assignment";
export { SAMPLE_SCRIPTS, type SampleScript } from "./scripts";
export { Writer } from "./writer";

export interface Sample {
  script: SampleScript;
  bundle: Bundle;
  /** The writer's private, unredacted record (kept on the student's side in the app). */
  record: PrivateRecord;
}

/** Generates the four demo submissions. Each writer gets a fresh signing key. */
export async function buildSamples(): Promise<{ assignment: Assignment; samples: Sample[] }> {
  const samples: Sample[] = [];
  for (const script of SAMPLE_SCRIPTS) {
    const { w, annotations } = script.run();
    const key = await generateSigningKey();
    const { bundle, record } = await seal({
      assignmentId: DEMO_ASSIGNMENT.id,
      events: w.events,
      annotations,
      disclosure: script.disclosure,
      signer: { ...key, displayName: script.writer },
      redact: script.redact,
      sealedAt: new Date(w.now + 20 * 60 * 1000),
    });
    samples.push({ script, bundle, record });
  }
  return { assignment: DEMO_ASSIGNMENT, samples };
}
