import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, ChevronLeft, ChevronRight, RefreshCw, History } from 'lucide-react';
import './GameHistoryPage.css';
import { getConfiguredUsername } from '../services/appSettings';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api').replace(/\/$/, '');
const DEFAULT_USERNAME = 'the_morningstar07';
const PAGE_SIZE = 50;

interface GameRecord {
  id: number;
  chesscom_game_id?: string;
  played_at?: string;
  white?: string | { username?: string };
  black?: string | { username?: string };
  result?: string;
  time_control?: string;
  termination?: string;
  move_count?: number;
  source?: string;
}

interface GamesResponse {
  games?: GameRecord[];
  items?: GameRecord[];
  results?: GameRecord[];
  total_games?: number;
  total?: number;
}

function playerName(value: GameRecord['white']): string {
  if (typeof value === 'string') return value;
  return value?.username || 'Unknown';
}

function formatDate(value?: string): string {
  if (!value) return 'Unknown date';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function getOutcome(game: GameRecord, username: string): 'WIN' | 'LOSS' | 'DRAW' | 'UNKNOWN' {
  const white = playerName(game.white).toLowerCase();
  const isWhite = white === username;
  const result = (game.result || '').toLowerCase();

  if (result === '1/2-1/2' || result === '½-½' || result.includes('draw')) return 'DRAW';
  if (result === '1-0') return isWhite ? 'WIN' : 'LOSS';
  if (result === '0-1') return isWhite ? 'LOSS' : 'WIN';
  return 'UNKNOWN';
}

interface GameHistoryPageProps {
  onAnalyzeGame: (gameId: number) => void;
}

export default function GameHistoryPage({ onAnalyzeGame }: GameHistoryPageProps) {
  const [username, setUsername] = useState(DEFAULT_USERNAME);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [games, setGames] = useState<GameRecord[]>([]);
  const [totalGames, setTotalGames] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadGames = useCallback(async () => {
    if (!settingsLoaded) return;
    setLoading(true);
    setError('');

    try {
      const query = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });
      if (search.trim()) query.set('opponent', search.trim());
      const response = await fetch(`${API_BASE}/games/player/${encodeURIComponent(username)}?${query}`);

      if (!response.ok) {
        throw new Error(`Games API returned HTTP ${response.status}`);
      }

      const data = await response.json() as GamesResponse;
      const records = data.games ?? data.items ?? data.results ?? [];

      setGames(records);
      setTotalGames(data.total_games ?? data.total ?? records.length);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load game history.');
    } finally {
      setLoading(false);
    }
  }, [page, search, username, settingsLoaded]);

  useEffect(() => {
    void getConfiguredUsername().then(value => { setUsername(value); setSettingsLoaded(true); });
  }, []);

  useEffect(() => {
    let cancelled = false;

    // Defer the request until after the effect has completed.
    const timer = window.setTimeout(() => { if (!cancelled) void loadGames(); }, search ? 250 : 0);
    const poll = window.setInterval(() => { if (!cancelled) void loadGames(); }, 60_000);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearInterval(poll);
    };
  }, [loadGames, search]);

  const filteredGames = useMemo(() => games.filter((game) => {
    const outcome = getOutcome(game, username);
    return filter === 'ALL' || outcome === filter;
  }), [games, filter, username]);

  const totalPages = Math.max(1, Math.ceil(totalGames / PAGE_SIZE));

  return (
    <div className="game-history-page">
      <header className="history-header">
        <div>
          <div className="history-eyebrow"><History size={14} /> PLAYER DATABASE</div>
          <h1>Game History</h1>
          <p>Explore your imported Chess.com games and review your results.</p>
        </div>
        <button className="history-refresh" onClick={() => void loadGames()} disabled={loading}>
          <RefreshCw size={15} className={loading ? 'history-spinning' : ''} />
          Refresh
        </button>
      </header>

      <section className="history-summary">
        <div className="history-stat">
          <span>TOTAL IMPORTED GAMES</span>
          <strong>{totalGames.toLocaleString('en-IN')}</strong>
        </div>
        <div className="history-stat">
          <span>SHOWING ON THIS PAGE</span>
          <strong>{games.length}</strong>
        </div>
        <div className="history-stat">
          <span>PAGE</span>
          <strong>{page + 1} <small>/ {totalPages}</small></strong>
        </div>
      </section>

      <section className="history-table-panel">
        <div className="history-toolbar">
          <div className="history-search">
            <Search size={16} />
            <input
              value={search}
              onChange={(event) => { setPage(0); setSearch(event.target.value); }}
              placeholder="Search opponent..."
              aria-label="Search opponent"
            />
          </div>
          <select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter game result">
            <option value="ALL">All results</option>
            <option value="WIN">Wins</option>
            <option value="LOSS">Losses</option>
            <option value="DRAW">Draws</option>
          </select>
        </div>

        {loading ? (
          <div className="history-message">Loading your games...</div>
        ) : error ? (
          <div className="history-message history-error">
            {error}
            <button onClick={() => void loadGames()}>Try again</button>
          </div>
        ) : filteredGames.length === 0 ? (
          <div className="history-message">No games match your search or filter.</div>
        ) : (
          <div className="history-table-scroll">
            <table className="history-table">
              <thead>
                <tr>
                  <th>DATE</th>
                  <th>WHITE</th>
                  <th>BLACK</th>
                  <th>RESULT</th>
                  <th>TIME CONTROL</th>
                  <th>MOVES</th>
                  <th>GAME ID</th>
                  <th>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {filteredGames.map((game) => {
                  const outcome = getOutcome(game, username);
                  return (
                    <tr key={game.id}>
                      <td>{formatDate(game.played_at)}</td>
                      <td className={playerName(game.white).toLowerCase() === username ? 'history-own-player' : ''}>
                        {playerName(game.white)}
                      </td>
                      <td className={playerName(game.black).toLowerCase() === username ? 'history-own-player' : ''}>
                        {playerName(game.black)}
                      </td>
                      <td>
                        <span className={`history-result result-${outcome.toLowerCase()}`}>{outcome}</span>
                      </td>
                      <td>{game.time_control || '—'}</td>
                      <td>{game.move_count ?? '—'}</td>
                      <td className="history-id">#{game.id}</td>
                      <td>
                        <button
                          type="button"
                          className="history-analyze-button"
                          onClick={() => onAnalyzeGame(game.id)}
                          aria-label={`Analyze game ${game.id}`}
                        >
                          Analyze
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <footer className="history-pagination">
          <span>Showing page {page + 1} of {totalPages}</span>
          <div>
            <button
              onClick={() => setPage((current) => Math.max(0, current - 1))}
              disabled={page === 0 || loading}
              aria-label="Previous page"
            >
              <ChevronLeft size={17} /> Previous
            </button>
            <button
              onClick={() => setPage((current) => Math.min(totalPages - 1, current + 1))}
              disabled={page >= totalPages - 1 || loading}
              aria-label="Next page"
            >
              Next <ChevronRight size={17} />
            </button>
          </div>
        </footer>
      </section>

      <div className="history-note">
        <span className="history-note-dot" />
        Data loaded from your local Chess Intelligence database · Chess.com archive import
      </div>
    </div>
  );
}
