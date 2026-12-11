import { afterEach, describe, expect, it } from "vitest";
import { makeMtDateTime, setClockForTests } from "../src/config.js";
import { parseMaptapShare } from "../src/parser.js";

function share(monthDay: string, rounds: string, final: number): string {
  return `www.maptap.gg ${monthDay}\n${rounds}\nFinal score: ${final}`;
}

function setToday(dateStr: string): void {
  setClockForTests(() => makeMtDateTime(dateStr, 12, 0));
}

afterEach(() => {
  setClockForTests(null);
});

describe("parseMaptapShare", () => {
  it("parses valid share", () => {
    setToday("2026-07-20");
    const parsed = parseMaptapShare(share("July 20", "88🎉 96🔥 97🔥 97😱 7😱", 690));
    expect(parsed).toEqual({
      gameDate: "2026-07-20",
      roundScores: [88, 96, 97, 97, 7],
      roundEmojis: ["🎉", "🔥", "🔥", "😱", "😱"],
      finalScore: 690,
    });
  });

  it("captures flag-prefixed rounds and empty emoji rounds", () => {
    setToday("2026-07-20");
    const flags = parseMaptapShare(
      "<https://maptap.gg> July 20\n🇬🇧83 🇫🇷91 🇯🇵100 🇺🇸77 🇧🇷64\nFinal score: 797",
    );
    expect(flags?.roundScores).toEqual([83, 91, 100, 77, 64]);
    expect(flags?.roundEmojis).toEqual(["🇬🇧", "🇫🇷", "🇯🇵", "🇺🇸", "🇧🇷"]);

    const plain = parseMaptapShare(share("July 20", "100 100 100 100 100", 1000));
    expect(plain?.roundEmojis).toEqual(["", "", "", "", ""]);
  });

  it("keeps Dec 31 game pasted on Jan 1 in old year", () => {
    setToday("2027-01-01");
    const parsed = parseMaptapShare(share("December 31", "100 100 100 100 100", 1000));
    expect(parsed?.gameDate).toBe("2026-12-31");
  });

  it("puts Jan 1 game pasted late on Dec 31 into new year", () => {
    setToday("2026-12-31");
    const parsed = parseMaptapShare(share("Jan 1", "100 100 100 100 100", 1000));
    expect(parsed?.gameDate).toBe("2027-01-01");
  });

  it("resolves Feb 29 to leap year", () => {
    setToday("2029-01-02");
    const parsed = parseMaptapShare(share("Feb 29", "100 100 100 100 100", 1000));
    expect(parsed?.gameDate).toBe("2028-02-29");
  });

  it("rejects final score that does not match rounds", () => {
    setToday("2026-07-20");
    expect(parseMaptapShare(share("July 20", "88 96 97 97 7", 1000))).toBeNull();
  });

  it("rejects out-of-range round", () => {
    setToday("2026-07-20");
    expect(parseMaptapShare(share("July 20", "101 96 97 97 7", 697))).toBeNull();
  });

  it("rejects unknown month", () => {
    setToday("2026-07-20");
    expect(parseMaptapShare(share("Smarch 20", "88 96 97 97 7", 690))).toBeNull();
  });
});
