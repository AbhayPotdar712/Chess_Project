import { useMemo, useState } from 'react';
import type { OpeningAnalytics, OpeningPerformance } from '../types/chess';
import './OpeningIntelligencePage.css';

interface Props {
  analytics: OpeningAnalytics | null;
  error: string;
}

type SideFilter = 'all' | 'white' | 'black';
type SortOption = 'games' | 'win_rate' | 'name' | 'average_plies';

function formatPercent(value: number | null | undefined): string {
  return value == null ? '—' : `${value.toFixed(1)}%`;
}

function getSideStats(opening: OpeningPerformance, side: SideFilter) {
  if (side === 'white') {
    return {
      games: opening.white_games,
      wins: opening.white_wins,
      winRate: opening.white_win_rate,
    };
  }

  if (side === 'black') {
    return {
      games: opening.black_games,
      wins: opening.black_wins,
      winRate: opening.black_win_rate,
    };
  }

  return {
    games: opening.games,
    wins: opening.wins,
    winRate: opening.win_rate,
  };
}

export default function OpeningIntelligencePage({ analytics, error }: Props) {
  const [search, setSearch] = useState('');
  const [side, setSide] = useState<SideFilter>('all');
  const [sort, setSort] = useState<SortOption>('games');

  const openings = useMemo(() => {
    const query = search.trim().toLowerCase();

    return [...(analytics?.openings ?? [])]
      .filter((opening) => {
        const matchesSearch =
          !query ||
          opening.name.toLowerCase().includes(query) ||
          opening.eco_codes.some((code) => code.toLowerCase().includes(query));

        const matchesSide =
          side === 'all' ||
          (side === 'white' && opening.white_games > 0) ||
          (side === 'black' && opening.black_games > 0);

        return matchesSearch && matchesSide;
      })
      .sort((a, b) => {
        if (sort === 'win_rate') {
          return getSideStats(b, side).winRate! - getSideStats(a, side).winRate!;
        }
        if (sort === 'name') return a.name.localeCompare(b.name);
        if (sort === 'average_plies') return b.average_plies - a.average_plies;
        return getSideStats(b, side).games - getSideStats(a, side).games;
      });
  }, [analytics, search, side, sort]);

  if (!analytics) {
    return (
      <section className="opening-page">
        <div className="opening-page-heading">
          <div>
            <span className="opening-eyebrow">CHESS INTELLIGENCE / REPERTOIRE</span>
            <h1>Opening Intelligence</h1>
            <p>Your opening repertoire and performance breakdown.</p>
          </div>
        </div>
        <div className="opening-empty-state">
          {error || 'Loading your opening statistics...'}
        </div>
      </section>
    );
  }

  const totalOpeningGames = analytics.openings.reduce(
    (sum, opening) => sum + opening.games,
    0,
  );

  const topOpening = [...analytics.openings].sort(
    (a, b) => b.games - a.games,
  )[0];

  const bestOpening = [...analytics.openings]
    .filter((opening) => opening.games >= 5)
    .sort((a, b) => b.win_rate - a.win_rate)[0];

  const whiteGames = analytics.openings.reduce(
    (sum, opening) => sum + opening.white_games,
    0,
  );

  const blackGames = analytics.openings.reduce(
    (sum, opening) => sum + opening.black_games,
    0,
  );

  return (
    <section className="opening-page">
      <div className="opening-page-heading">
        <div>
          <span className="opening-eyebrow">CHESS INTELLIGENCE / REPERTOIRE</span>
          <h1>Opening Intelligence</h1>
          <p>
            Understand your opening choices, identify strengths and discover
            where your repertoire needs work.
          </p>
        </div>
        <div className="opening-live-indicator">
          <span />
          LIVE DATABASE
        </div>
      </div>

      <div className="opening-summary-grid">
        <article className="opening-summary-card">
          <span className="opening-card-label">CLASSIFIED GAMES</span>
          <strong>{analytics.classified_games.toLocaleString()}</strong>
          <small>Of {analytics.parsed_games.toLocaleString()} parsed games</small>
        </article>

        <article className="opening-summary-card">
          <span className="opening-card-label">UNIQUE OPENINGS</span>
          <strong>{analytics.openings_count.toLocaleString()}</strong>
          <small>Opening variations identified</small>
        </article>

        <article className="opening-summary-card">
          <span className="opening-card-label">WHITE REPERTOIRE</span>
          <strong>{whiteGames.toLocaleString()}</strong>
          <small>Games played as White</small>
        </article>

        <article className="opening-summary-card">
          <span className="opening-card-label">BLACK REPERTOIRE</span>
          <strong>{blackGames.toLocaleString()}</strong>
          <small>Games played as Black</small>
        </article>
      </div>

      <div className="opening-feature-grid">
        <article className="opening-feature-card">
          <span className="opening-card-label">MOST PLAYED OPENING</span>
          <h2>{topOpening?.name ?? 'Not available'}</h2>
          <strong>{topOpening?.games.toLocaleString() ?? '—'} games</strong>
          <small>
            {topOpening?.eco_codes.slice(0, 3).join(' · ') || 'ECO not available'}
          </small>
        </article>

        <article className="opening-feature-card">
          <span className="opening-card-label">HIGHEST WIN RATE</span>
          <h2>{bestOpening?.name ?? 'Not enough data'}</h2>
          <strong>
            {bestOpening ? formatPercent(bestOpening.win_rate) : '—'}
          </strong>
          <small>
            {bestOpening
              ? `${bestOpening.games} games · minimum 5 games`
              : 'Play more games to establish a reliable result'}
          </small>
        </article>
      </div>

      <div className="opening-table-panel">
        <div className="opening-table-heading">
          <div>
            <h2>Opening repertoire</h2>
            <p>
              {openings.length} openings shown · {totalOpeningGames.toLocaleString()}{' '}
              classified games
            </p>
          </div>
          <span className="opening-data-tag">POSTGRESQL · CHESS.COM</span>
        </div>

        <div className="opening-controls">
          <div className="opening-search">
            <span aria-hidden="true">⌕</span>
            <input
              type="search"
              placeholder="Search opening or ECO code..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search openings"
            />
          </div>

          <select
            value={side}
            onChange={(event) => setSide(event.target.value as SideFilter)}
            aria-label="Filter by playing side"
          >
            <option value="all">All positions</option>
            <option value="white">As White</option>
            <option value="black">As Black</option>
          </select>

          <select
            value={sort}
            onChange={(event) => setSort(event.target.value as SortOption)}
            aria-label="Sort openings"
          >
            <option value="games">Most played</option>
            <option value="win_rate">Highest win rate</option>
            <option value="name">Opening name</option>
            <option value="average_plies">Average game length</option>
          </select>
        </div>

        <div className="opening-table-scroll">
          <table className="opening-data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>OPENING / ECO</th>
                <th>GAMES</th>
                <th>W / L / D</th>
                <th>WIN RATE</th>
                <th>WHITE WIN RATE</th>
                <th>BLACK WIN RATE</th>
                <th>AVG. MOVES</th>
              </tr>
            </thead>
            <tbody>
              {openings.map((opening, index) => {
                const stats = getSideStats(opening, side);
                const eco = opening.eco_codes.slice(0, 2).join(', ');

                return (
                  <tr key={`${opening.name}-${index}`}>
                    <td className="opening-rank">{index + 1}</td>
                    <td>
                      <div className="opening-name-cell">
                        <strong>{opening.name}</strong>
                        <span>{eco || 'ECO unavailable'}</span>
                      </div>
                    </td>
                    <td className="opening-number">
                      {stats.games.toLocaleString()}
                    </td>
                    <td className="opening-record">
                      <span className="opening-win">{opening.wins}W</span>
                      <span className="opening-loss">{opening.losses}L</span>
                      <span className="opening-draw">{opening.draws}D</span>
                    </td>
                    <td>
                      <div className="opening-winrate-cell">
                        <strong>{formatPercent(stats.winRate)}</strong>
                        <div className="opening-progress">
                          <span
                            style={{
                              width: `${Math.max(0, Math.min(100, stats.winRate ?? 0))}%`,
                            }}
                          />
                        </div>
                      </div>
                    </td>
                    <td>{formatPercent(opening.white_win_rate)}</td>
                    <td>{formatPercent(opening.black_win_rate)}</td>
                    <td>{(opening.average_plies / 2).toFixed(1)}</td>
                  </tr>
                );
              })}

              {openings.length === 0 && (
                <tr>
                  <td colSpan={8} className="opening-no-results">
                    No openings match your search or selected filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="opening-table-footer">
          <span>
            Showing {openings.length} of {analytics.openings_count} openings
          </span>
          <span>
            {analytics.unclassified_games.toLocaleString()} unclassified games
          </span>
        </div>
      </div>

      <p className="opening-data-note">
        {analytics.data_note}
      </p>
    </section>
  );
}
