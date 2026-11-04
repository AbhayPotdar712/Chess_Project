import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Crosshair, BrainCircuit, Target, Shield,
  RefreshCw, Activity, TrendingUp, Swords, Crown,
} from 'lucide-react';
import './PlayerDnaPage.css';
import { getConfiguredUsername } from '../services/appSettings';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api').replace(/\/$/, '');
const DEFAULT_USERNAME = 'the_morningstar07';

interface RawMetric {
  name?: string;
  label?: string;
  key?: string;
  metric?: string;
  score?: number;
  value?: number;
  percentage?: number;
  description?: string;
  explanation?: string;
}

interface DnaMetric {
  name: string;
  score: number;
  description: string;
}

interface DnaResponse {
  username?: string;
  total_games?: number;
  games_analyzed?: number;
  analyzed_games?: number;
  metrics?: RawMetric[] | Record<string, unknown>;
  data_note?: string;
  [key: string]: unknown;
}

const descriptions: Record<string, string> = {
  'tactical activity': 'Frequency of captures and checks in your recorded moves.',
  'opening variety': 'Diversity of your recorded opening move sequences.',
  'endgame tendency': 'How frequently your games reach the endgame threshold.',
  'positional discipline': 'A heuristic based on your saved centipawn-loss evaluations.',
  'consistency': 'A heuristic derived from the variation in your centipawn loss.',
};

const icons = [
  <Swords size={21} />,
  <BrainCircuit size={21} />,
  <Crown size={21} />,
  <Shield size={21} />,
  <Target size={21} />,
];

function normaliseName(value: string): string {
  return value
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function collectMetrics(data: DnaResponse): DnaMetric[] {
  const found: DnaMetric[] = [];
  const seen = new Set<string>();

  const add = (name: string, value: unknown, description?: string) => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return;

    const cleanName = normaliseName(name);
    const id = cleanName.toLowerCase();

    if (seen.has(id)) return;
    seen.add(id);

    found.push({
      name: cleanName,
      score: value,
      description: description ||
        descriptions[id] ||
        'Calculated from your recorded chess-game data.',
    });
  };

  const visit = (value: unknown, parentKey = '') => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item, parentKey);
      return;
    }

    if (!value || typeof value !== 'object') return;

    const object = value as Record<string, unknown>;
    const name = object.name ?? object.label ?? object.metric ?? object.key;
    const score = object.score ?? object.value ?? object.percentage;

    if (typeof name === 'string') {
      add(
        name,
        score,
        typeof object.description === 'string'
          ? object.description
          : typeof object.explanation === 'string'
            ? object.explanation
            : undefined,
      );
    } else if (parentKey && typeof score === 'number') {
      add(parentKey, score);
    } else if (parentKey && typeof value === 'number') {
      add(parentKey, value);
    }

    for (const [key, child] of Object.entries(object)) {
      if (key === 'description' || key === 'explanation') continue;
      if (child && typeof child === 'object') visit(child, key);
    }
  };

  visit(data.metrics ?? data);
  return found;
}

function scoreLabel(score: number): string {
  if (score >= 80) return 'HIGH';
  if (score >= 60) return 'MODERATE';
  if (score >= 40) return 'DEVELOPING';
  return 'NEEDS ATTENTION';
}

export default function PlayerDnaPage() {
  const [username, setUsername] = useState(DEFAULT_USERNAME);
  const [data, setData] = useState<DnaResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDna = useCallback(async (player: string) => {
    setLoading(true);
    setError('');

    try {
      const response = await fetch(
        `${API_BASE}/analysis/players/${encodeURIComponent(player)}/dna`
      );

      if (!response.ok) {
        throw new Error(`Player DNA API returned HTTP ${response.status}`);
      }

      setData(await response.json() as DnaResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Player DNA.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void getConfiguredUsername().then(player => { setUsername(player); void loadDna(player); });
  }, [loadDna]);

  const metrics = useMemo(() => data ? collectMetrics(data) : [], [data]);

  if (loading) {
    return <div className="dna-page"><div className="dna-message">Analysing your playing profile...</div></div>;
  }

  if (error || !data) {
    return (
      <div className="dna-page">
        <div className="dna-message dna-error">
          {error || 'Player DNA data is unavailable.'}
          <button onClick={() => void loadDna(username)}>Try again</button>
        </div>
      </div>
    );
  }

  const games = data.total_games ?? data.games_analyzed ?? data.analyzed_games;

  return (
    <div className="dna-page">
      <header className="dna-header">
        <div>
          <div className="dna-eyebrow"><Crosshair size={15} /> PLAYING STYLE INTELLIGENCE</div>
          <h1>Player DNA</h1>
          <p>A data-driven view of your chess habits, tendencies and playing characteristics.</p>
        </div>
        <button className="dna-refresh" onClick={() => void loadDna(username)}>
          <RefreshCw size={15} /> Refresh profile
        </button>
      </header>

      <section className="dna-hero">
        <div className="dna-hero-icon"><BrainCircuit size={32} /></div>
        <div className="dna-hero-copy">
          <span>YOUR CHESS IDENTITY</span>
          <h2>The pattern behind your moves.</h2>
          <p>
            Your profile is calculated from recorded games and saved engine evaluations.
            Each indicator represents a different aspect of your playing behaviour.
          </p>
        </div>
        <div className="dna-hero-user">
          <span>PLAYER</span>
          <strong>{data.username || username}</strong>
          {typeof games === 'number' && <small>{games.toLocaleString('en-IN')} games analysed</small>}
        </div>
      </section>

      <div className="dna-section-heading">
        <div>
          <span>FIVE PLAYING-STYLE DIMENSIONS</span>
          <h2>Your Player DNA profile</h2>
        </div>
        <span className="dna-count">{metrics.length} METRICS</span>
      </div>

      {metrics.length > 0 ? (
        <section className="dna-metric-grid">
          {metrics.map((metric, index) => (
            <article className="dna-metric-card" key={metric.name}>
              <div className="dna-card-top">
                <div className="dna-card-icon">{icons[index % icons.length]}</div>
                <span className="dna-card-number">0{index + 1}</span>
              </div>
              <h3>{metric.name}</h3>
              <div className="dna-score-line">
                <strong>{metric.score.toFixed(1)}</strong>
                <span>{scoreLabel(metric.score)}</span>
              </div>
              <div
                className="dna-progress-track"
                role="progressbar"
                aria-label={metric.name}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(100, Math.max(0, metric.score))}
              >
                <div
                  className="dna-progress-fill"
                  style={{ width: `${Math.min(100, Math.max(0, metric.score))}%` }}
                />
              </div>
              <p>{metric.description}</p>
            </article>
          ))}
        </section>
      ) : (
        <section className="dna-empty">
          <Activity size={24} />
          <h3>No recognised DNA metrics returned</h3>
          <p>The API responded, but its metric fields did not match the expected format. Your data has not been replaced with sample values.</p>
        </section>
      )}

      <section className="dna-interpretation">
        <div className="dna-interpretation-icon"><TrendingUp size={21} /></div>
        <div>
          <span>HOW TO INTERPRET THIS PROFILE</span>
          <h2>Use these indicators as training signals.</h2>
          <p>
            A higher score is not automatically better for every dimension.
            For example, tactical activity measures frequency, not tactical accuracy.
            Opening variety measures diversity, not opening quality.
            Interpret each score according to its definition.
          </p>
        </div>
      </section>

      <footer className="dna-footer">
        <span className="dna-footer-dot" />
        CUSTOM HEURISTIC METRICS · LOCAL DATABASE · NOT AN OFFICIAL CHESS.COM RATING
      </footer>
    </div>
  );
}
