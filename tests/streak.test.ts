import { describe, expect, it } from "vitest";
import { pad2 } from "../src/config.js";
import { currentStreak } from "../src/streak.js";

const TODAY = "2026-11-15";

function dates(...days: number[]): Set<string> {
  return new Set(days.map((d) => `2026-11-${pad2(d)}`));
}

describe("currentStreak", () => {
  it("counts consecutive days including today", () => {
    expect(currentStreak(dates(15, 14, 13), TODAY)).toBe(3);
  });

  it("keeps streak alive if today is not played yet", () => {
    expect(currentStreak(dates(14, 13, 12), TODAY)).toBe(3);
  });

  it("does not count every other day as a streak", () => {
    expect(currentStreak(dates(15, 13, 11), TODAY)).toBe(1);
  });

  it("breaks streak on a gap", () => {
    expect(currentStreak(dates(15, 14, 12, 11, 10), TODAY)).toBe(2);
  });

  it("returns 0 when last played two days ago", () => {
    expect(currentStreak(dates(13, 12), TODAY)).toBe(0);
  });

  it("returns 0 for no games", () => {
    expect(currentStreak(new Set(), TODAY)).toBe(0);
  });
});
