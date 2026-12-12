export type TeamKey = "magma" | "ocean";

export interface MetaResponse {
  today: string;
  latestDate: string;
  currentWeek: {
    isoYear: number;
    isoWeek: number;
    period: string;
    startDate: string;
    endDate: string;
  };
  currentMonth: {
    year: number;
    month: number;
    period: string;
  };
  teamBattleActive: boolean;
  latestTeamWeek: string | null;
  currentBungusId: string | null;
  sexiestDiscordId: string | null;
  availableDates: string[];
  availableWeeks: {
    isoYear: number;
    isoWeek: number;
    period: string;
    startDate: string;
    endDate: string;
    hasTeams: boolean;
  }[];
  availableMonths: {
    year: number;
    month: number;
    period: string;
  }[];
}

export interface DailyScoreEntry {
  rank: number;
  playerId: number;
  discordId: string;
  username: string;
  team: TeamKey | null;
  finalScore: number;
  rounds: number[];
  roundEmojis: (string | null)[] | null;
}

export interface ShotHighlight {
  username: string;
  discord_id: string | null;
  round: number;
  score: number;
  group_avg: number;
  value: number;
}

export interface WhiffHighlight {
  username: string;
  discord_id: string | null;
  round: number;
  score: number;
  cost: number;
}

export interface DailyResponse {
  gameDate: string;
  isToday: boolean;
  scores: DailyScoreEntry[];
  roundAverages: number[] | null;
  highlights: {
    group_avg: number;
    player_count: number;
    hardest_round: number;
    hardest_round_avg: number;
    shot: ShotHighlight | null;
    whiff: WhiffHighlight | null;
  } | null;
  twinsies: {
    score: number;
    players: { discordId: string; username: string; team: TeamKey | null }[];
  }[];
}

export interface PeriodHighlights {
  group_avg: number;
  total_games: number;
  hardest_day: { game_date: string; avg: number };
  high_game: { username: string; discord_id: string | null; score: number; game_date: string };
  shot: (ShotHighlight & { game_date: string }) | null;
  whiff: (WhiffHighlight & { game_date: string }) | null;
}

export interface WeeklyStandingEntry {
  rank: number;
  playerId: number;
  discordId: string;
  username: string;
  team: TeamKey | null;
  weeklyScore: number;
  weeklyAvg: number;
  bestScore: number;
  gamesPlayed: number;
  days: {
    gameDate: string;
    score: number | null;
    rounds: number[] | null;
    roundEmojis: (string | null)[] | null;
    dropped: boolean;
  }[];
}

export interface WeeklyResponse {
  isoYear: number;
  isoWeek: number;
  period: string;
  startDate: string;
  endDate: string;
  isCurrentWeek: boolean;
  drops: number;
  standings: WeeklyStandingEntry[];
  highlights: PeriodHighlights | null;
  bungus: {
    discord_id: string;
    username: string;
    worst_score: number;
    game_date: string;
    team: TeamKey | null;
  } | null;
  lostBud: {
    discordId: string;
    username: string;
    team: TeamKey | null;
    score: number;
    round: number;
    gameDate: string;
  } | null;
}

export interface MonthlyResponse {
  year: number;
  month: number;
  period: string;
  daysInMonth: number;
  drops: number;
  isCurrentMonth: boolean;
  standings: {
    rank: number;
    discordId: string;
    username: string;
    monthlyScore: number;
    monthlyAvg: number;
    bestScore: number;
    gamesPlayed: number;
  }[];
  highlights: PeriodHighlights | null;
  awards: {
    mostImproved: {
      discordId: string;
      username: string;
      improvement: number;
      currAvg: number;
      prevAvg: number;
    } | null;
    getALife: { discordId: string; username: string; days: number }[];
    mia: { discordId: string; username: string; gamesPlayed: number }[];
  };
}

export interface AllTimeResponse {
  standings: {
    rank: number;
    discordId: string;
    username: string;
    bestScore: number;
    avgScore: number;
    totalScore: number;
    gamesPlayed: number;
    isSeededOnly: boolean;
  }[];
  shameBoard: {
    rank: number;
    discordId: string;
    username: string;
    worstScore: number;
    avgScore: number;
    gamesPlayed: number;
  }[];
}

export interface HandicapResponse {
  gameDate: string;
  windowDays: number;
  minGames: number;
  groupAvg: number | null;
  entries: {
    rank: number;
    playerId: number;
    discordId: string;
    username: string;
    team: TeamKey | null;
    raw: number;
    personalAvg: number;
    handicapDelta: number;
    adjusted: number;
    rounds: number[];
    roundEmojis: (string | null)[] | null;
  }[];
}

export interface PlayerPointChip {
  points: number;
  label: string;
}

export interface DayPlayerAttribution {
  player_id: number;
  discord_id: string;
  username: string;
  draft_rank: number | null;
  joined_midweek: boolean;
  played: boolean;
  final_score: number | null;
  rounds: number[] | null;
  round_emojis: (string | null)[] | null;
  chips: PlayerPointChip[];
  net_points: number;
}

export interface DayTeamBreakdown {
  played: number;
  roster_size: number;
  avg: number | null;
  team_avg_bonus: number;
  total: number;
  events: [number, string, string][];
  players: DayPlayerAttribution[];
}

export interface DayBreakdown {
  game_date: string;
  teams: Record<TeamKey, DayTeamBreakdown>;
}

export interface BonusEntry {
  key: "team_avg" | "high_game" | "clutch_r5" | "weekly_bungus" | "lost_bud";
  emoji: string;
  label: string;
  weight: number;
  magma_val?: number;
  ocean_val?: number;
  magma_holder?: { username: string; final_score: number } | null;
  ocean_holder?: { username: string; final_score: number } | null;
  detail?: {
    score: number;
    holders: { username: string; team: TeamKey; game_date: string; round?: number }[];
  } | null;
  magma_pts: number;
  ocean_pts: number;
  outcome: "magma" | "ocean" | "tie" | "none";
}

export interface WeeklyTeamMember {
  player_id: number;
  discord_id: string;
  username: string;
  team_key: TeamKey;
  draft_rank: number | null;
  draft_avg: number;
  joined_midweek: number;
}

export interface TeamPlayerSummaryRow {
  player_id: number;
  discord_id: string;
  username: string;
  draft_rank: number | null;
  draft_avg: number;
  joined_midweek: boolean;
  games_played: number;
  avg_score: number | null;
  best_score: number | null;
  total_net_points: number;
  chips_count: number;
}

export interface TeamsResponse {
  active: boolean;
  isoYear: number;
  isoWeek: number;
  period: string;
  startDate: string;
  endDate: string;
  isFinal: boolean;
  battle: {
    iso_year: number;
    iso_week: number;
    members: Record<TeamKey, WeeklyTeamMember[]>;
    days: DayBreakdown[];
    bonuses: BonusEntry[];
    running_points: Record<TeamKey, number>;
    bonus_points: Record<TeamKey, number>;
    magma_points: number;
    ocean_points: number;
    winner: TeamKey | null;
    tiebreaker_used: boolean;
    total_games: number;
  } | null;
  allWeekDays: DayBreakdown[];
  weekPlayerSummary: Record<TeamKey, TeamPlayerSummaryRow[]>;
  rules: {
    dailyWeights: {
      dailyAvgWin: number;
      dailyTop3: number[];
      perfectRound: number;
      score950: number;
      score1000: number;
      dailyBungus: number;
      fumble: number;
    };
    weeklyWeights: {
      teamAvg: number;
      highGame: number;
      clutchR5: number;
      weeklyBungus: number;
      lostBud: number;
    };
  };
}

export interface PlayerStats {
  games_played: number;
  total_score: number;
  best_score: number | null;
  avg_score: number;
  rolling_avg: number;
  streak: number;
  turkeys: number;
  perfect_scores: number;
  perfect_rounds: number;
  fumbles: number;
  nice_count: number;
  team_wins: number;
  team_losses: number;
  team_ties: number;
}

export interface PlayersListResponse {
  players: {
    playerId: number;
    discordId: string;
    username: string;
    currentTeam: TeamKey | null;
    isBungus: boolean;
    isSexiest: boolean;
    stats: PlayerStats;
  }[];
}

export interface PlayerProfileGame {
  gameDate: string;
  finalScore: number;
  rounds: number[];
  roundEmojis: (string | null)[] | null;
  isoWeek: number;
  weekPeriod: string;
  countedInWeekly: boolean;
}

export interface PlayerProfileResponse {
  playerId: number;
  discordId: string;
  username: string;
  today: string;
  currentWeekPeriod: string;
  currentTeam: TeamKey | null;
  isBungus: boolean;
  isSexiest: boolean;
  teamBattleActive: boolean;
  legacyBest: number | null;
  stats: PlayerStats;
  achievements: {
    id: number;
    type: string;
    period: string;
    metadata: Record<string, unknown> | null;
    createdAt: string;
  }[];
  recentGames: PlayerProfileGame[];
}
