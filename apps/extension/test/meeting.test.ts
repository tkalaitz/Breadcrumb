import { describe, expect, it } from "vitest";
import { emptyMap, learn, meetingHeight, scaleOf, topOf, type ScreenMap } from "../src/meeting";

const view = { innerHeight: 800, devicePixelRatio: 2 };
const moves = (...points: [number, number][]): ScreenMap => points.reduce((m, [c, s]) => learn(m, c, s, true), emptyMap);

describe("where the two halves of the line meet", () => {
  it("falls back to the bottom edge before the pointer has moved over the page", () => {
    expect(meetingHeight({ screenY: 500, fromBottom: 300, dpr: 2 }, emptyMap, view)).toBe(500);
  });

  it("uses the screen height once the page knows where it sits", () => {
    // The page's top is 120px down the screen (tabs and toolbar), and it isn't zoomed.
    const map = moves([100, 220]);
    // The panel's item is at screen y 600 -> page y 480, wherever the panel's own bottom edge is.
    expect(meetingHeight({ screenY: 600, fromBottom: 999, dpr: 2 }, map, view)).toBe(480);
  });

  it("measures the page's zoom from pointer positions far enough apart", () => {
    // Zoomed to 125%: 100 page px move 125 screen px.
    const map = moves([100, 245], [300, 495]);
    expect(scaleOf(map)).toBe(1.25);
    // top = 245 - 100 * 1.25 = 120; screen 620 -> (620 - 120) / 1.25 = 400
    expect(meetingHeight({ screenY: 620, fromBottom: 0, dpr: 2 }, map, view)).toBe(400);
  });

  it("assumes the zoom from devicePixelRatio until it is measured", () => {
    const map = moves([100, 245]);
    const zoomed = { innerHeight: 800, devicePixelRatio: 2.5 }; // page at 125% of the panel
    expect(meetingHeight({ screenY: 620, fromBottom: 0, dpr: 2 }, map, zoomed)).toBe(400);
    expect(meetingHeight({ screenY: null, fromBottom: 250, dpr: 2 }, emptyMap, zoomed)).toBe(600);
  });

  it("ignores events with no movement, such as the moves Chrome makes up while content scrolls", () => {
    const map = moves([100, 220], [300, 420]);
    // A made-up move with a screen position that doesn't match the real ones.
    expect(learn(map, 300, 900, false)).toBe(map);
    expect(meetingHeight({ screenY: 600, fromBottom: 0, dpr: 2 }, map, view)).toBe(480);
  });

  it("is not moved by one odd sample among good ones", () => {
    const map = moves([100, 220], [200, 320], [300, 420], [400, 520], [250, 900]);
    expect(topOf(map, 1)).toBe(120);
  });
});
