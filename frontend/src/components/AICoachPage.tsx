import LocalCoachChat from "./LocalCoachChat";
import PersonalizedTrainingPlan from "./PersonalizedTrainingPlan";
import RecurringMistakeDetector from "./RecurringMistakeDetector";
import TacticalPatternInsights from "./TacticalPatternInsights";
import OpeningRepertoireCoach from "./OpeningRepertoireCoach";
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BrainCircuit, Target, TrendingUp, Shield, Zap,
  RefreshCw, Lightbulb, Activity, Clock3
} from 'lucide-react';
import './AICoachPage.css';
import { getConfiguredUsername } from '../services/appSettings';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api').replace(/\/$/, '');
const DEFAULT_USERNAME = 'the_morningstar07';

interface ColorStats {
  games?: number;
  wins?: number;
  losses?: number;
  draws?: number;
  win_rate?: number;
}

interface PlayerStats {
  total_games?: number;
  completed_games?: number;
  wins?: number;
  losses?: number;
  draws?: number;
  win_rate?: number;
  color_performance?: {
    white?: ColorStats;
    black?: ColorStats;
  };
  time_control_distribution?: Record<string, number>;
}

interface CoachingInsight {
  title: string;
  detail: string;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  icon: 'target' | 'shield' | 'trend' | 'clock';
}

function number(value?: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export default function AICoachPage() {
  const [username, setUsername] = useState(DEFAULT_USERNAME);
  const [stats, setStats] = useState<PlayerStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const response = await fetch(
        `${API_BASE}/games/stats/${encodeURIComponent(username)}`
      );

      if (!response.ok) {
        throw new Error(`Statistics API returned HTTP ${response.status}`);
      }

      const data = await response.json() as PlayerStats;
      setStats(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load coaching data.');
    } finally {
      setLoading(false);
    }
  }, [username]);

  useEffect(() => { void getConfiguredUsername().then(setUsername); }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadData());
    const poll = window.setInterval(() => { void loadData(); }, 60_000);
    return () => window.clearInterval(poll);
  }, [loadData]);

  const insights = useMemo<CoachingInsight[]>(() => {
    if (!stats) return [];

    const results: CoachingInsight[] = [];
    const white = stats.color_performance?.white;
    const black = stats.color_performance?.black;
    const whiteRate = number(white?.win_rate);
    const blackRate = number(black?.win_rate);
    const overallRate = number(stats.win_rate);

    if (white && black && Math.abs(whiteRate - blackRate) >= 3) {
      const weaker = whiteRate < blackRate ? 'White' : 'Black';
      const stronger = whiteRate < blackRate ? 'Black' : 'White';
      const gap = Math.abs(whiteRate - blackRate).toFixed(2);

      results.push({
        title: `Review your games as ${weaker}`,
        detail: `Your win rate with ${weaker} is ${gap} percentage points below your ${stronger} win rate. Review your openings and early-game decisions with this colour.`,
        priority: 'HIGH',
        icon: 'target',
      });
    }

    if (overallRate < 50) {
      results.push({
        title: 'Focus on reducing losses',
        detail: `Your recorded win rate is ${overallRate.toFixed(2)}%. Review recurring mistakes in your recent losses and identify decisions you could improve.`,
        priority: 'HIGH',
        icon: 'shield',
      });
    } else {
      results.push({
        title: 'Build on your winning performance',
        detail: `Your recorded win rate is ${overallRate.toFixed(2)}%. Review your strongest games to identify repeatable decisions and opening patterns.`,
        priority: 'MEDIUM',
        icon: 'trend',
      });
    }

    const controls = stats.time_control_distribution || {};
    const controlEntries = Object.entries(controls).filter(([, count]) => number(count) > 0);
    const dominant = controlEntries.sort((a, b) => number(b[1]) - number(a[1]))[0];

    if (dominant) {
      const total = controlEntries.reduce((sum, [, count]) => sum + number(count), 0);
      const share = total ? (number(dominant[1]) / total) * 100 : 0;

      results.push({
        title: 'Develop time-control flexibility',
        detail: `${dominant[0]} is your most frequent recorded time-control category (${share.toFixed(1)}% of classified games). Consider occasional slower games to practise calculation and decision-making.`,
        priority: 'MEDIUM',
        icon: 'clock',
      });
    }

    results.push({
      title: 'Create a consistent review routine',
      detail: 'After each game, review critical positions, identify one recurring weakness, and record one lesson to apply in your next session.',
      priority: 'LOW',
      icon: 'trend',
    });

    return results;
  }, [stats]);

  const iconFor = (name: CoachingInsight['icon']) => {
    if (name === 'target') return <Target size={19} />;
    if (name === 'shield') return <Shield size={19} />;
    if (name === 'clock') return <Clock3 size={19} />;
    return <TrendingUp size={19} />;
  };

  if (loading) {
    return <div className="coach-page"><div className="coach-message">Loading your coaching profile...</div></div>;
  }

  if (error || !stats) {
    return (
      <div className="coach-page">
        <div className="coach-message coach-error">
          {error || 'No statistics are available.'}
          <button onClick={() => void loadData()}>Try again</button>
        </div>
      </div>
    );
  }

  const games = number(stats.total_games ?? stats.completed_games);
  const wins = number(stats.wins);
  const losses = number(stats.losses);
  const draws = number(stats.draws);
  const winRate = number(stats.win_rate);
  const whiteRate = stats.color_performance?.white?.win_rate;
  const blackRate = stats.color_performance?.black?.win_rate;

  return (
    <div className="coach-page">
      <header className="coach-header">
        <div>
          <div className="coach-eyebrow"><BrainCircuit size={15} /> PERSONAL PERFORMANCE INTELLIGENCE</div>
          <h1>AI Coach</h1>
          <p>Your training priorities, based on your imported Chess.com game history.</p>
        </div>
        <button className="coach-refresh" onClick={() => void loadData()}>
          <RefreshCw size={15} /> Refresh analysis
        </button>
      </header>

      <section className="coach-intro">
        <div className="coach-orb"><BrainCircuit size={30} /></div>
        <div>
          <span>YOUR PERSONAL COACHING PROFILE</span>
          <h2>Progress through deliberate practice.</h2>
          <p>Insights below are generated from your recorded game statistics, not invented game evaluations.</p>
        </div>
      </section>

      <section className="coach-metrics">
        <article className="coach-metric">
          <span><Activity size={14} /> GAMES ANALYSED</span>
          <strong>{games.toLocaleString('en-IN')}</strong>
          <small>Imported completed games</small>
        </article>
        <article className="coach-metric">
          <span><TrendingUp size={14} /> WIN RATE</span>
          <strong>{winRate.toFixed(2)}%</strong>
          <small>{wins.toLocaleString('en-IN')} wins</small>
        </article>
        <article className="coach-metric">
          <span><Shield size={14} /> LOSSES</span>
          <strong>{losses.toLocaleString('en-IN')}</strong>
          <small>{games ? ((losses / games) * 100).toFixed(2) : '0.00'}% of games</small>
        </article>
        <article className="coach-metric">
          <span><Zap size={14} /> DRAWS</span>
          <strong>{draws.toLocaleString('en-IN')}</strong>
          <small>{games ? ((draws / games) * 100).toFixed(2) : '0.00'}% of games</small>
        </article>
      </section>

      <div className="coach-section-heading">
        <div>
          <span className="coach-section-label">PERSONALISED DEVELOPMENT</span>
          <h2>Recommended training priorities</h2>
        </div>
        <span className="coach-count">{insights.length} INSIGHTS</span>
      </div>

      <section className="coach-insights">
        {insights.map((item, index) => (
          <article className="coach-insight" key={item.title}>
            <div className="coach-insight-icon">{iconFor(item.icon)}</div>
            <div className="coach-insight-content">
              <div className="coach-insight-meta">
                <span>PRIORITY {String(index + 1).padStart(2, '0')}</span>
                <span className={`coach-priority priority-${item.priority.toLowerCase()}`}>{item.priority}</span>
              </div>
              <h3>{item.title}</h3>
              <p>{item.detail}</p>
            </div>
          </article>
        ))}
      </section>

      <section className="coach-color-panel">
        <div className="coach-section-heading">
          <div>
            <span className="coach-section-label">COLOUR PERFORMANCE</span>
            <h2>White vs Black</h2>
          </div>
        </div>
        <div className="coach-color-grid">
          <div className="coach-color-card">
            <div className="coach-color-name"><span className="chess-white-piece">♔</span> White</div>
            <strong>{typeof whiteRate === 'number' ? `${whiteRate.toFixed(2)}%` : 'N/A'}</strong>
            <small>{number(stats.color_performance?.white?.games)} games</small>
          </div>
          <div className="coach-color-card">
            <div className="coach-color-name"><span className="chess-black-piece">♚</span> Black</div>
            <strong>{typeof blackRate === 'number' ? `${blackRate.toFixed(2)}%` : 'N/A'}</strong>
            <small>{number(stats.color_performance?.black?.games)} games</small>
          </div>
        </div>
      </section>

      <section className="coach-training-plan">
        <div className="coach-plan-icon"><Lightbulb size={22} /></div>
        <div>
          <span>RECOMMENDED DAILY ROUTINE</span>
          <h2>45-minute focused practice</h2>
          <div className="coach-routine">
            <div><b>15 min</b><span>Tactical puzzles</span></div>
            <div><b>15 min</b><span>Review one previous game</span></div>
            <div><b>15 min</b><span>Opening and endgame practice</span></div>
          </div>
        </div>
      </section>

      <footer className="coach-disclaimer">
        <span className="coach-status-dot" />
        STATISTICS-BASED COACHING · HEURISTIC RECOMMENDATIONS · NOT ENGINE-GENERATED MOVE ANALYSIS
      </footer>

      <LocalCoachChat />
      <PersonalizedTrainingPlan />
      <RecurringMistakeDetector />
      <TacticalPatternInsights />
      <OpeningRepertoireCoach />
    </div>
  );
}
