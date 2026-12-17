import { describe, expect, it } from "vitest";
import { coverageOf, describeCoverage } from "../src/coverage";

const MIN = 60_000;
const sessions = [
  { start: 0, end: 30 * MIN },
  { start: 100 * MIN, end: 130 * MIN },
  { start: 200 * MIN, end: 230 * MIN },
];

describe("coverage", () => {
  it("counts a session as seen when Breadcrumb ran for nearly all of it", () => {
    // Beats every 30 s start a few seconds late and stop a little early: still seen, thanks to the slack.
    expect(coverageOf(sessions, [[0.5 * MIN, 29.5 * MIN]])).toEqual({ sessions: 3, seen: 1, partly: 0 });
  });

  it("counts a session Breadcrumb saw only half of as partly seen", () => {
    expect(coverageOf(sessions, [[115 * MIN, 140 * MIN]])).toEqual({ sessions: 3, seen: 0, partly: 1 });
  });

  it("joins overlapping stretches without counting them twice", () => {
    const c = coverageOf(sessions, [
      [200 * MIN, 215 * MIN],
      [205 * MIN, 216 * MIN],
      [214 * MIN, 230 * MIN],
    ]);
    expect(c).toEqual({ sessions: 3, seen: 1, partly: 0 });
  });

  it("counts a session with a noted paste as seen, even with no open times (older versions)", () => {
    expect(coverageOf(sessions, [], [110 * MIN])).toEqual({ sessions: 3, seen: 1, partly: 0 });
  });

  it("says it plainly in each case", () => {
    expect(describeCoverage({ sessions: 3, seen: 3, partly: 0 })).toBe(
      "Breadcrumb was running on this computer during all 3 writing sessions, so it could see any text pasted here.",
    );
    expect(describeCoverage({ sessions: 1, seen: 0, partly: 0 })).toMatch(/^Breadcrumb wasn't running on this computer during the writing session\./);
    expect(describeCoverage({ sessions: 11, seen: 4, partly: 1 })).toBe(
      "Breadcrumb was running on this computer during 4 of the 11 writing sessions, and for part of 1 more. It can tell pasted text from other text only while it was running.",
    );
    expect(describeCoverage({ sessions: 0, seen: 0, partly: 0 })).toBeNull();
  });
});
