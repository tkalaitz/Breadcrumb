import fc from "fast-check";
import { beforeAll, describe, expect, it } from "vitest";
import {
  buildSessionRecords,
  isElided,
  replay,
  seal,
  SealError,
  splitSessions,
  verifyBundle,
  generateSigningKey,
  type Bundle,
  type Disclosure,
  type SigningKey,
  type EditEvent,
} from "../src";
import { eventLogArb } from "./arbitraries";

const disclosure: Disclosure = { policyTier: "limited", usedAI: false, tasks: [], tools: [] };
let key: SigningKey;

beforeAll(async () => {
  key = await generateSigningKey();
});

const roundTrip = (b: Bundle): Bundle => JSON.parse(JSON.stringify(b));

async function sealEvents(events: EditEvent[], redact: number[] = [], salts?: string[]) {
  return seal({
    assignmentId: "test",
    events,
    disclosure,
    signer: { ...key, displayName: "Test Writer" },
    redact,
    salts,
    sealedAt: new Date(Date.UTC(2026, 10, 23)),
  });
}

/** An event log plus a subset of its sessions (never the last) to make private. */
const sealCase = eventLogArb().chain(({ events, text }) => {
  const sessionCount = splitSessions(events).length;
  const redactable = Array.from({ length: sessionCount - 1 }, (_, i) => i);
  return fc.record({
    events: fc.constant(events),
    text: fc.constant(text),
    redact: fc.subarray(redactable),
  });
});

describe("seal → verify", () => {
  it("verifies for any history and any choice of private sessions, and the root does not depend on the choice", async () => {
    await fc.assert(
      fc.asyncProperty(sealCase, async ({ events, text, redact }) => {
        const full = await sealEvents(events);
        const salts = full.record.sessions.map((s) => s.salt);
        const redacted = await sealEvents(events, redact, salts);

        expect(redacted.bundle.finalText).toBe(text);
        expect(redacted.bundle.payload.merkleRoot).toBe(full.bundle.payload.merkleRoot);
        expect(redacted.bundle.sessions.filter(isElided).map((s) => s.index)).toEqual([...redact].sort((a, b) => a - b));

        const report = await verifyBundle(roundTrip(redacted.bundle));
        expect(report.checks.filter((c) => c.status === "fail")).toEqual([]);
        expect(report.ok).toBe(true);
      }),
      { numRuns: 60 },
    );
  });

  it("replays each revealed session back to its recorded end state when nothing is private", async () => {
    await fc.assert(
      fc.asyncProperty(eventLogArb(), async ({ events, text }) => {
        const { bundle } = await sealEvents(events);
        expect(replay(events)).toBe(text);
        const report = await verifyBundle(bundle);
        expect(report.sessions.every((s) => s.start === "verified" && s.end === "verified")).toBe(true);
      }),
      { numRuns: 30 },
    );
  });

  it("refuses to make the last session private", async () => {
    const { events } = fc.sample(eventLogArb(), 1)[0]!;
    const last = splitSessions(events).length - 1;
    await expect(sealEvents(events, [last])).rejects.toThrow(SealError);
  });

  it("refuses an empty history", async () => {
    await expect(sealEvents([])).rejects.toThrow(SealError);
  });
});

describe("tamper evidence", () => {
  type Tamper = { name: string; apply: (b: Bundle) => boolean };
  const failed = (b: Bundle) => verifyBundle(b).then((r) => r.ok === false);

  const firstRevealed = (b: Bundle) => b.sessions.find((s) => !isElided(s)) as Exclude<Bundle["sessions"][number], { elided: true }>;

  const tampers: Tamper[] = [
    {
      name: "changing the submitted text",
      apply: (b) => {
        b.finalText += "x";
        return true;
      },
    },
    {
      name: "changing an inserted character",
      apply: (b) => {
        const s = firstRevealed(b);
        const e = s.events.find((ev) => ev.ins.length > 0);
        if (!e) return false;
        e.ins = (e.ins[0] === "x" ? "y" : "x") + e.ins.slice(1);
        return true;
      },
    },
    {
      name: "shifting an edit's timestamp",
      apply: (b) => {
        const s = firstRevealed(b);
        s.events[s.events.length - 1]!.t += 1;
        s.end += 1;
        b.payload.sessionSummaries[s.index]!.end += 1;
        return true;
      },
    },
    {
      name: "changing a salt",
      apply: (b) => {
        const s = firstRevealed(b);
        s.salt = (s.salt[0] === "0" ? "1" : "0") + s.salt.slice(1);
        return true;
      },
    },
    {
      name: "changing a signed summary",
      apply: (b) => {
        b.payload.sessionSummaries[0]!.added += 1;
        return true;
      },
    },
    {
      name: "changing the disclosure",
      apply: (b) => {
        b.payload.disclosure.usedAI = !b.payload.disclosure.usedAI;
        return true;
      },
    },
    {
      name: "removing the first session",
      apply: (b) => {
        if (b.sessions.length < 2) return false;
        b.sessions.shift();
        b.payload.sessionSummaries.shift();
        return true;
      },
    },
    {
      name: "swapping two sessions",
      apply: (b) => {
        if (b.sessions.length < 2) return false;
        [b.sessions[0], b.sessions[1]] = [b.sessions[1]!, b.sessions[0]!];
        return true;
      },
    },
  ];

  for (const tamper of tampers) {
    it(`detects ${tamper.name}`, async () => {
      await fc.assert(
        fc.asyncProperty(sealCase, async ({ events, redact }) => {
          const { bundle } = await sealEvents(events, redact);
          const copy = roundTrip(bundle);
          fc.pre(tamper.apply(copy));
          expect(await failed(copy)).toBe(true);
        }),
        { numRuns: 25 },
      );
    });
  }

  it("rejects something that isn't a bundle", async () => {
    const report = await verifyBundle({ hello: "world" });
    expect(report.ok).toBe(false);
    expect(report.checks[0]!.id).toBe("format");
  });
});

describe("redaction privacy", () => {
  const t0 = Date.UTC(2026, 10, 16, 23);
  const hour = 3_600_000;
  const notes = "private notes about my family";
  // Session 0 (private): write notes. Session 1: delete the notes, write the essay. Session 2: small edit.
  const events: EditEvent[] = [
    { v: 1, seq: 0, t: t0, pos: 0, del: 0, ins: notes, src: "typed" },
    { v: 1, seq: 1, t: t0 + hour, pos: 0, del: notes.length, ins: "", src: "delete" },
    { v: 1, seq: 2, t: t0 + hour + 1000, pos: 0, del: 0, ins: "A public essay.", src: "typed" },
    { v: 1, seq: 3, t: t0 + 2 * hour, pos: 15, del: 0, ins: " The end.", src: "typed" },
  ];

  it("hides private text that never reaches the submission, and still verifies", async () => {
    const { bundle } = await sealEvents(events, [0]);
    expect(JSON.stringify(bundle)).not.toContain("family");
    expect(bundle.sessions[1]).toMatchObject({ checkpoint: [{ hidden: notes.length }] });
    const report = await verifyBundle(roundTrip(bundle));
    expect(report.ok).toBe(true);
    expect(report.sessions.map((s) => [s.start, s.end])).toEqual([
      ["private", "private"],
      ["hidden", "verified"],
      ["verified", "verified"],
    ]);
  });

  it("reveals private-session text that survives into the submission", async () => {
    const kept: EditEvent[] = [
      { v: 1, seq: 0, t: t0, pos: 0, del: 0, ins: "Kept sentence. scratch", src: "typed" },
      { v: 1, seq: 1, t: t0 + hour, pos: 14, del: 8, ins: " More.", src: "typed" },
    ];
    const { bundle } = await sealEvents(kept, [0]);
    expect(bundle.sessions[1]).toMatchObject({ checkpoint: [{ text: "Kept sentence." }, { hidden: 8 }] });
    expect(JSON.stringify(bundle)).not.toContain("scratch");
    expect((await verifyBundle(bundle)).ok).toBe(true);
  });

  it("produces the same records as a direct build", () => {
    const { records, finalText } = buildSessionRecords(events);
    expect(records).toHaveLength(3);
    expect(finalText).toBe("A public essay. The end.");
  });
});
