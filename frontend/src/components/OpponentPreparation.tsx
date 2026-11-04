import { useEffect, useMemo, useState } from 'react';
import './OpponentPreparation.css';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api';
const USERNAME = 'the_morningstar07';

type Game = Record<string, unknown>;

type OpponentSummary = {
  name: string;
  games: Game[];
  wins: number;
  losses: number;
  draws: number;
  whiteGames: number;
  blackGames: number;
  openings: Record<string, number>;
  timeControls: Record<string, number>;
};

function getPlayerName(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') return value;

  if (typeof value === 'object') {
    const player = value as Record<string, unknown>;
    const user = player.user;

    if (typeof player.username === 'string') return player.username;
    if (typeof player.name === 'string') return player.name;

    if (user && typeof user === 'object') {
      const nestedUser = user as Record<string, unknown>;
      if (typeof nestedUser.name === 'string') return nestedUser.name;
    }
  }

  return '';
}

function getResult(game: Game): string {
  return String(game.result || game.outcome || '').toLowerCase();
}

function getOpponent(game: Game): string {
  const direct = getPlayerName(
    game.opponent || game.opponent_username || game.opponent_name
  );
  if (direct) return direct;

  const white = getPlayerName(game.white || game.white_player);
  const black = getPlayerName(game.black || game.black_player);

  if (white && black) {
    return white.toLowerCase() === USERNAME.toLowerCase() ? black : white;
  }

  return '';
}

function getMyColor(game: Game): 'white' | 'black' | 'unknown' {
  const white = getPlayerName(game.white || game.white_player).toLowerCase();
  const black = getPlayerName(game.black || game.black_player).toLowerCase();

  if (white === USERNAME.toLowerCase()) return 'white';
  if (black === USERNAME.toLowerCase()) return 'black';

  const color = String(game.player_color || game.color || '').toLowerCase();
  if (color === 'white' || color === 'black') return color;

  return 'unknown';
}

function getOutcome(game: Game): 'win' | 'loss' | 'draw' | 'unknown' {
  const result = getResult(game);

  if (['win', 'won', '1-0', 'white_win', 'black_win'].includes(result)) {
    if (result === '1-0') {
      return getMyColor(game) === 'white' ? 'win' : 'loss';
    }
    if (result === 'white_win') {
      return getMyColor(game) === 'white' ? 'win' : 'loss';
    }
    if (result === 'black_win') {
      return getMyColor(game) === 'black' ? 'win' : 'loss';
    }
    return 'win';
  }

  if (['loss', 'lost', '0-1'].includes(result)) {
    if (result === '0-1') {
      return getMyColor(game) === 'black' ? 'win' : 'loss';
    }
    return 'loss';
  }

  if (['draw', 'drawn', '1/2-1/2', '½-½'].includes(result)) return 'draw';

  return 'unknown';
}

function getOpening(game: Game): string {
  const opening = game.opening || game.opening_name || game.variation || game.eco;
  return typeof opening === 'string' ? opening : 'Unknown';
}

function getTimeControl(game: Game): string {
  return String(game.time_control || game.timeControl || game.time_class || 'Unknown');
}

export default function OpponentPreparation() {
  const [games, setGames] = useState<Game[]>([]);
  const [selectedOpponent, setSelectedOpponent] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiPlan, setAiPlan] = useState('');
  const [aiError, setAiError] = useState('');

  useEffect(() => {
    let active = true;

    async function loadGames() {
      try {
        setLoading(true);
        const allGames: Game[] = [];
        let offset = 0;
        const pageSize = 200;

        for (let page = 0; page < 30; page++) {
          const response = await fetch(
            `${API_BASE}/games/player/${USERNAME}?limit=${pageSize}&offset=${offset}`
          );

          if (!response.ok) {
            throw new Error(`Could not load game history (${response.status}).`);
          }

          const payload = await response.json();
          const batch = Array.isArray(payload)
            ? payload
            : payload.games || payload.items || payload.data || [];

          if (!Array.isArray(batch) || batch.length === 0) break;

          allGames.push(...batch);
          if (batch.length < pageSize) break;
          offset += pageSize;
        }

        if (active) setGames(allGames);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load games.');
      } finally {
        if (active) setLoading(false);
      }
    }

    loadGames();
    return () => { active = false; };
  }, []);

  const opponentSummaries = useMemo(() => {
    const grouped = new Map<string, Game[]>();

    games.forEach((game) => {
      const name = getOpponent(game);
      if (!name || name.toLowerCase() === USERNAME.toLowerCase()) return;
      const key = name.toLowerCase();
      const existing = grouped.get(key) || [];
      existing.push(game);
      grouped.set(key, existing);
    });

    return Array.from(grouped.entries())
      .map(([key, opponentGames]) => {
        const name = getOpponent(opponentGames[0]) || key;
        const summary: OpponentSummary = {
          name,
          games: opponentGames,
          wins: 0,
          losses: 0,
          draws: 0,
          whiteGames: 0,
          blackGames: 0,
          openings: {},
          timeControls: {},
        };

        opponentGames.forEach((game) => {
          const outcome = getOutcome(game);
          if (outcome === 'win') summary.wins++;
          if (outcome === 'loss') summary.losses++;
          if (outcome === 'draw') summary.draws++;

          const color = getMyColor(game);
          if (color === 'white') summary.whiteGames++;
          if (color === 'black') summary.blackGames++;

          const opening = getOpening(game);
          summary.openings[opening] = (summary.openings[opening] || 0) + 1;

          const control = getTimeControl(game);
          summary.timeControls[control] = (summary.timeControls[control] || 0) + 1;
        });

        return summary;
      })
      .sort((a, b) => b.games.length - a.games.length);
  }, [games]);

  const selected = opponentSummaries.find(
    (opponent) => opponent.name.toLowerCase() === selectedOpponent.toLowerCase()
  );

  const winRate = selected && selected.games.length
    ? ((selected.wins / selected.games.length) * 100).toFixed(1)
    : '0.0';

  const topOpenings = selected
    ? Object.entries(selected.openings).sort((a, b) => b[1] - a[1]).slice(0, 5)
    : [];

  const topTimeControls = selected
    ? Object.entries(selected.timeControls).sort((a, b) => b[1] - a[1]).slice(0, 5)
    : [];

  async function generatePreparation() {
    if (!selected) return;

    setAiLoading(true);
    setAiError('');
    setAiPlan('');

    const evidence = {
      opponent: selected.name,
      sample_size: selected.games.length,
      your_record: {
        wins: selected.wins,
        losses: selected.losses,
        draws: selected.draws,
        win_rate_percent: Number(winRate),
      },
      games_as_white: selected.whiteGames,
      games_as_black: selected.blackGames,
      encountered_openings: topOpenings.map(([opening, count]) => ({ opening, count })),
      encountered_time_controls: topTimeControls.map(([control, count]) => ({
        time_control: control,
        count,
      })),
    };

    try {
      const response = await fetch(`${API_BASE}/coach/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question:
            'Create a practical chess match preparation plan using only the supplied evidence. ' +
            'Separate observed facts from hypotheses. Do not claim to know the opponent’s style, ' +
            'tactical habits, or weaknesses unless the data proves it. Include opening preparation, ' +
            'color-specific preparation, practical match strategy, and what additional games or ' +
            'analysis would improve this report. If the sample is small, say so.',
          game_context: JSON.stringify(evidence, null, 2),
          skill_level: 'intermediate',
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.detail || payload.error || 'Local AI request failed.');
      }

      setAiPlan(payload.answer || payload.response || payload.message || 'No preparation plan was returned.');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Could not generate preparation plan.');
    } finally {
      setAiLoading(false);
    }
  }

  if (loading) {
    return <section className="opponent-prep"><p>Loading your opponent history…</p></section>;
  }

  if (error) {
    return <section className="opponent-prep"><p className="prep-error">{error}</p></section>;
  }

  return (
    <section className="opponent-prep">
      <div className="prep-heading">
        <div>
          <span className="prep-eyebrow">MATCH INTELLIGENCE</span>
          <h2>Opponent Preparation</h2>
          <p>Prepare using patterns from your recorded head-to-head games.</p>
        </div>
        <div className="prep-total">
          <strong>{opponentSummaries.length}</strong>
          <span>Opponents found</span>
        </div>
      </div>

      <div className="prep-selector">
        <label htmlFor="opponent-select">Select opponent</label>
        <select
          id="opponent-select"
          value={selectedOpponent}
          onChange={(event) => {
            setSelectedOpponent(event.target.value);
            setAiPlan('');
            setAiError('');
          }}
        >
          <option value="">Choose an opponent…</option>
          {opponentSummaries.map((opponent) => (
            <option key={opponent.name} value={opponent.name}>
              {opponent.name} — {opponent.games.length} games
            </option>
          ))}
        </select>
      </div>

      {!selected && (
        <div className="prep-empty">
          <span className="prep-empty-icon">♟</span>
          <h3>Select an opponent to begin</h3>
          <p>Your imported games will be used to build a head-to-head preparation report.</p>
          {opponentSummaries.length === 0 && (
            <p>No opponents could be identified. The game-history API may use different player field names.</p>
          )}
        </div>
      )}

      {selected && (
        <>
          <div className="prep-profile">
            <div>
              <span className="prep-eyebrow">TARGET PLAYER</span>
              <h3>{selected.name}</h3>
              <p>{selected.games.length} recorded head-to-head games</p>
            </div>
            <div className="prep-record">
              <strong>{selected.wins}–{selected.losses}–{selected.draws}</strong>
              <span>Your wins – losses – draws</span>
            </div>
          </div>

          <div className="prep-metrics">
            <article className="prep-metric">
              <span>Your win rate</span>
              <strong>{winRate}%</strong>
            </article>
            <article className="prep-metric">
              <span>Games as White</span>
              <strong>{selected.whiteGames}</strong>
            </article>
            <article className="prep-metric">
              <span>Games as Black</span>
              <strong>{selected.blackGames}</strong>
            </article>
            <article className="prep-metric">
              <span>Recorded games</span>
              <strong>{selected.games.length}</strong>
            </article>
          </div>

          <div className="prep-columns">
            <article className="prep-card">
              <h3>Opening encounters</h3>
              {topOpenings.length ? topOpenings.map(([opening, count]) => (
                <div className="prep-list-row" key={opening}>
                  <span>{opening}</span><strong>{count}</strong>
                </div>
              )) : <p>No opening data available.</p>}
            </article>

            <article className="prep-card">
              <h3>Time-control encounters</h3>
              {topTimeControls.length ? topTimeControls.map(([control, count]) => (
                <div className="prep-list-row" key={control}>
                  <span>{control}</span><strong>{count}</strong>
                </div>
              )) : <p>No time-control data available.</p>}
            </article>
          </div>

          <div className="prep-ai-card">
            <div>
              <span className="prep-eyebrow">LOCAL AI COACH · OLLAMA</span>
              <h3>Generate match preparation</h3>
              <p>Build an actionable plan from this head-to-head evidence.</p>
            </div>
            <button onClick={generatePreparation} disabled={aiLoading}>
              {aiLoading ? 'Generating plan…' : '✦ Generate preparation plan'}
            </button>
            {aiError && <p className="prep-error">{aiError}</p>}
            {aiPlan && <div className="prep-ai-answer">{aiPlan}</div>}
          </div>

          <p className="prep-disclaimer">
            Data scope: your imported games against this opponent only. Opening frequency
            reflects recorded encounters, not necessarily the opponent’s complete repertoire.
            Unknown results and missing player metadata may affect the statistics.
          </p>
        </>
      )}
    </section>
  );
}
