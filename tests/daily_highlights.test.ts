import { describe, expect, it } from "vitest";
import { computeDailyHighlights, computePeriodHighlights } from "../src/database.js";

function row(name: string, rounds: number[]) {
  const weights = [1, 1, 2, 3, 3];
  return {
    username: name,
    round_scores: JSON.stringify(rounds),
    final_score: rounds.reduce((s, r, i) => s + r * weights[i], 0),
  };
}

describe("highlights", () => {
  it("rewards beating the field on a hard round over a common 100", () => {
    const scores = [
      row("Ace", [100, 100, 100, 50, 100]),
      row("Zach", [90, 90, 90, 85, 90]),
      row("Dave", [100, 100, 100, 54, 100]),
    ];
    const shot = computeDailyHighlights(scores).shot!;
    expect([shot.username, shot.round]).toEqual(["Zach", 4]);
    expect(shot.group_avg).toBe(52);
    expect(shot.value).toBe((85 - 52) * 3);
  });

  it("finds costliest miss after round weighting for whiff", () => {
    const scores = [
      row("Low R1", [20, 100, 100, 100, 100]),
      row("Low R5", [100, 100, 100, 100, 40]),
    ];
    const whiff = computeDailyHighlights(scores).whiff!;
    expect([whiff.username, whiff.round, whiff.cost]).toEqual(["Low R5", 5, 180]);
  });

  it("gives solo player no shot but can whiff", () => {
    const h = computeDailyHighlights([row("Solo", [100, 100, 100, 100, 90])]);
    expect(h.shot).toBeNull();
    expect(h.whiff?.cost).toBe(30);
  });

  it("gives all-perfect day no whiff or shot", () => {
    const h = computeDailyHighlights([
      row("A", [100, 100, 100, 100, 100]),
      row("B", [100, 100, 100, 100, 100]),
    ]);
    expect(h.shot).toBeNull();
    expect(h.whiff).toBeNull();
  });

  it("computes group numbers and hardest round", () => {
    const a = row("A", [90, 80, 70, 60, 40]);
    const b = row("B", [90, 80, 70, 60, 60]);
    const h = computeDailyHighlights([a, b]);
    expect(h.player_count).toBe(2);
    expect([h.hardest_round, h.hardest_round_avg]).toEqual([5, 50]);
    expect(h.group_avg).toBe((a.final_score + b.final_score) / 2);
  });

  it("computes period highlights across multiple days", () => {
    const scores = [
      { ...row("chicken__man.", [100, 98, 95, 97, 81]), game_date: "2026-11-12" },
      { ...row("pitystomper69", [96, 91, 88, 100, 93]), game_date: "2026-11-12" },
      { ...row("Zach Coury", [94, 79, 92, 96, 90]), game_date: "2026-11-13" },
      { ...row("Connor", [90, 62, 97, 54, 91]), game_date: "2026-11-13" },
      { ...row("Dave", [93, 95, 31, 74, 12]), game_date: "2026-11-14" },
      { ...row("Connor", [80, 80, 80, 80, 80]), game_date: "2026-11-14" },
      { ...row("Ace", [80, 80, 80, 80, 80]), game_date: "2026-11-14" },
    ];
    const h = computePeriodHighlights(scores)!;
    expect(h.total_games).toBe(7);
    expect(h.hardest_day.game_date).toBe("2026-11-14");
    expect([h.high_game.username, h.high_game.score, h.high_game.game_date]).toEqual([
      "pitystomper69",
      942,
      "2026-11-12",
    ]);
    expect([h.shot?.username, h.shot?.round, h.shot?.game_date]).toEqual([
      "Zach Coury",
      4,
      "2026-11-13",
    ]);
    expect([h.whiff?.username, h.whiff?.round, h.whiff?.cost, h.whiff?.game_date]).toEqual([
      "Dave",
      5,
      264,
      "2026-11-14",
    ]);
  });
});
