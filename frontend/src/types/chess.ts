
export type MoveQuality =
  | "Best"
  | "Excellent"
  | "Good"
  | "Inaccuracy"
  | "Mistake"
  | "Blunder"
  | "Mate score change"
  | "Not analyzed"
  | "Unclassified";

export interface MoveAnalysis {
  ply: number;
  move_number: number;
  color: "white" | "black" | string;
  played_move: string;
  best_move: string | null;
  score_before_cp: number | null;
  score_after_cp: number | null;
  cp_loss: number | null;
  mate_before?: number | null;
  mate_after?: number | null;
  engine_name?: string | null;
  engine_version?: string | null;
  depth?: number | null;
  evaluated_at?: string | null;
  move_quality: MoveQuality;

  fen_before?: string | null;
  fen_after?: string | null;
  is_analyzed?: boolean;
}

export interface PlayerPerformance {
  moves_analyzed: number;
  cpl_sample_size: number;
  accuracy: number | null;
  average_centipawn_loss: number | null;
}

export interface GameSummary {
  total_moves: number;
  total_moves_analyzed: number;
  total_moves_unanalyzed: number;
  average_centipawn_loss: number | null;
  cpl_sample_size: number;
  accuracy_metric: string;
  overall_accuracy: number;
}

export interface MoveQualityCounts {
  [quality: string]: number;
  Best: number;
  Excellent: number;
  Good: number;
  Inaccuracy: number;
  Mistake: number;
  Blunder: number;
  "Mate score change": number;
}

export interface GameReport {
  game_id: number;
  white_username?: string | null;
  black_username?: string | null;
  opening?: string | null;
  score_perspective?: "white" | string;
  analysis_depths?: number[];
  result: string | null;
  time_control: string | null;
  played_at: string | null;
  summary: GameSummary;
  white: PlayerPerformance;
  black: PlayerPerformance;
  move_quality_counts: MoveQualityCounts;
  moves: MoveAnalysis[];
}

export interface HealthResponse {
  status: string;
  service: string;
  components?: Record<string, string>;
}

export interface ColorPerformance {
  games: number;
  wins: number;
  losses: number;
  draws: number;
  win_rate: number;
}

export interface MonthlyPerformance {
  month: string;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  win_rate: number;
}

export interface PlayerStatistics {
  username: string;
  total_games: number;
  completed_games: number;
  wins: number;
  losses: number;
  draws: number;
  unfinished: number;
  win_rate: number;
  loss_rate: number;
  draw_rate: number;
  color_performance: {
    white: ColorPerformance;
    black: ColorPerformance;
  };
  time_control_distribution: Record<string, number>;
  monthly_performance: MonthlyPerformance[];
}

export interface PhasePerformance {
  phase: string;
  accuracy: number | null;
  average_centipawn_loss: number | null;
  moves_analyzed: number;
  games_analyzed: number;
  average_engine_depth: number | null;
  available: boolean;
}

export interface PlayerPhaseAnalytics {
  username: string;
  metric: string;
  formula: string;
  phase_definitions: Record<string, string>;
  total_moves_analyzed: number;
  total_games_analyzed: number;
  phases: {
    opening: PhasePerformance;
    middlegame: PhasePerformance;
    endgame: PhasePerformance;
  };
  data_note: string;
}

export interface PlayerDnaMetric {
  key: string;
  label: string;
  value: number | null;
  description: string;
  sample_size: number;
}

export interface PlayerDna {
  username: string;
  total_games: number;
  parsed_games: number;
  total_moves: number;
  analyzed_moves: number;
  captures: number;
  checks: number;
  endgame_games: number;
  unique_opening_sequences: number;
  metrics: PlayerDnaMetric[];
  data_note: string;
}

export interface OpeningPerformance {
  name: string;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  win_rate: number;
  white_games: number;
  white_wins: number;
  white_win_rate: number | null;
  black_games: number;
  black_wins: number;
  black_win_rate: number | null;
  average_plies: number;
  eco_codes: string[];
}

export interface OpeningAnalytics {
  username: string;
  total_games_in_database: number;
  parsed_games: number;
  classified_games: number;
  unclassified_games: number;
  completed_games: number;
  wins: number;
  losses: number;
  draws: number;
  overall_win_rate: number;
  openings_count: number;
  openings: OpeningPerformance[];
  data_note: string;
}
