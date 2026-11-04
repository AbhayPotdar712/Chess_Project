
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, Users, Trophy, Target, RefreshCw } from "lucide-react";
import "./OpponentIntelligencePage.css";
import { getConfiguredUsername } from "../services/appSettings";

const API = (import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api").replace(/\/$/, "");
const DEFAULT_USERNAME = "the_morningstar07";
const PAGE_SIZE = 200;

type Game = {
  id: number;
  played_at?: string;
  white?: string;
  black?: string;
  result?: string;
  time_control?: string;
  move_count?: number;
};

type Opponent = {
  username: string;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  whiteGames: number;
  blackGames: number;
  whiteWins: number;
  blackWins: number;
  lastPlayed: string;
};

type OpponentProfile = {
  username: string;
  display_name?: string | null;
  country?: string | null;
  avatar?: string | null;
  title?: string | null;
  joined?: number | null;
  followers?: number | null;
  url?: string | null;
};

function normalize(value: unknown) {
  return String(value ?? "").trim().toLowerCase();
}

function calculateOutcome(game: Game, userColor: "white" | "black") {
  const result = normalize(game.result);

  if (result === "1/2-1/2") return "draw";
  if (result === "*") return "unfinished";

  const userWon =
    (userColor === "white" && result === "1-0") ||
    (userColor === "black" && result === "0-1");

  const userLost =
    (userColor === "white" && result === "0-1") ||
    (userColor === "black" && result === "1-0");

  if (userWon) return "win";
  if (userLost) return "loss";
  return "unfinished";
}

export default function OpponentIntelligencePage() {
  const [username, setUsername] = useState(DEFAULT_USERNAME);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [profile, setProfile] = useState<OpponentProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState("");
  const detailRef = useRef<HTMLElement | null>(null);

  const loadGames = useCallback(async () => {
    if (!settingsLoaded) return;
    setLoading(true);
    setError("");

    try {
      const firstResponse = await fetch(
        `${API}/games/player/${encodeURIComponent(username)}?limit=${PAGE_SIZE}&offset=0`
      );

      if (!firstResponse.ok) {
        throw new Error(`Games API returned HTTP ${firstResponse.status}`);
      }

      const firstData = await firstResponse.json();
      const total = Number(firstData.total_games ?? firstData.total ?? 0);
      const firstGames: Game[] =
        firstData.games ?? firstData.items ?? firstData.results ?? [];

      const pages = Math.ceil(Math.max(0, total - firstGames.length) / PAGE_SIZE);

      const remaining = await Promise.all(
        Array.from({ length: pages }, (_, i) =>
          fetch(`${API}/games/player/${encodeURIComponent(username)}?limit=${PAGE_SIZE}&offset=${(i + 1) * PAGE_SIZE}`)
            .then(async response => {
              if (!response.ok) throw new Error(`Games API returned HTTP ${response.status}`);
              const data = await response.json();
              return (data.games ?? data.items ?? data.results ?? []) as Game[];
            })
        )
      );

      setGames([...firstGames, ...remaining.flat()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load opponent data.");
    } finally {
      setLoading(false);
    }
  }, [settingsLoaded, username]);

  useEffect(() => {
    void getConfiguredUsername().then(value => { setUsername(value); setSettingsLoaded(true); });
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadGames());
    const poll = window.setInterval(() => { void loadGames(); }, 60_000);
    return () => window.clearInterval(poll);
  }, [loadGames]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    void Promise.resolve().then(() => {
      if (controller.signal.aborted) return undefined;
      setProfile(null);
      setProfileLoading(true);
      setProfileError("");
      return fetch(`${API}/players/${encodeURIComponent(selected)}`, { signal: controller.signal });
    }).then(response => response && response.json().then(data => ({ response, data })))
      .then(async response => {
        if (!response) return;
        if (!response.response.ok) throw new Error(response.data.detail || `Profile API returned ${response.response.status}`);
        setProfile(response.data.player as OpponentProfile);
      })
      .catch(error => { if (error.name !== "AbortError") setProfileError(error instanceof Error ? error.message : "Profile unavailable."); })
      .finally(() => { if (!controller.signal.aborted) setProfileLoading(false); });
    return () => controller.abort();
  }, [selected]);

  useEffect(() => {
    if (!selected) return;
    const frame = window.requestAnimationFrame(() => {
      detailRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [selected]);

  const opponents = useMemo(() => {
    const map = new Map<string, Opponent>();

    for (const game of games) {
      const white = normalize(game.white);
      const black = normalize(game.black);
      const userIsWhite = white === username;
      const userIsBlack = black === username;

      if (!userIsWhite && !userIsBlack) continue;

      const opponentName = userIsWhite ? black : white;
      if (!opponentName || opponentName === username) continue;

      let item = map.get(opponentName);
      if (!item) {
        item = {
          username: opponentName,
          games: 0,
          wins: 0,
          losses: 0,
          draws: 0,
          whiteGames: 0,
          blackGames: 0,
          whiteWins: 0,
          blackWins: 0,
          lastPlayed: "",
        };
        map.set(opponentName, item);
      }

      item.games++;
      const color = userIsWhite ? "white" : "black";
      const outcome = calculateOutcome(game, color);

      if (outcome === "win") {
        item.wins++;
        if (color === "white") item.whiteWins++;
        else item.blackWins++;
      } else if (outcome === "loss") {
        item.losses++;
      } else if (outcome === "draw") {
        item.draws++;
      }

      if (color === "white") item.whiteGames++;
      else item.blackGames++;

      if (game.played_at && game.played_at > item.lastPlayed) {
        item.lastPlayed = game.played_at;
      }
    }

    return [...map.values()].sort((a, b) => b.games - a.games);
  }, [games, username]);

  const filtered = useMemo(() => {
    return opponents.filter(opponent => {
      const matchesSearch = opponent.username.includes(search.toLowerCase());
      const matchesFilter =
        filter === "all" ||
        (filter === "winning" && opponent.wins > opponent.losses) ||
        (filter === "losing" && opponent.losses > opponent.wins) ||
        (filter === "draws" && opponent.draws > 0);

      return matchesSearch && matchesFilter;
    });
  }, [opponents, search, filter]);

  const totals = useMemo(() => ({
    opponents: opponents.length,
    games: games.length,
    wins: opponents.reduce((sum, o) => sum + o.wins, 0),
    losses: opponents.reduce((sum, o) => sum + o.losses, 0),
  }), [opponents, games]);

  const activeOpponent = opponents.find(o => o.username === selected);

  return (
    <main className="opponent-page">
      <header className="opponent-header">
        <div>
          <div className="opponent-eyebrow">PLAYER INTELLIGENCE / HEAD-TO-HEAD</div>
          <h1>Opponent Intelligence</h1>
          <p>Understand your competitive history and performance against individual players.</p>
        </div>
        <button className="opponent-refresh" onClick={() => void loadGames()} disabled={loading}>
          <RefreshCw size={15}/> Refresh
        </button>
      </header>

      {error && <div className="opponent-error">{error}</div>}

      <section className="opponent-metrics">
        <article><Users/><span>Unique opponents</span><strong>{totals.opponents.toLocaleString()}</strong></article>
        <article><Target/><span>Games analysed</span><strong>{totals.games.toLocaleString()}</strong></article>
        <article><Trophy/><span>Wins against opponents</span><strong>{totals.wins.toLocaleString()}</strong></article>
        <article><Target/><span>Losses against opponents</span><strong>{totals.losses.toLocaleString()}</strong></article>
      </section>

      <section className="opponent-list-panel">
        <div className="opponent-list-heading">
          <div><h2>Opponent database</h2><p>Sorted by number of games played</p></div>
          <div className="opponent-search">
            <Search size={15}/>
            <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search opponent..."/>
          </div>
        </div>

        <div className="opponent-filters">
          {[
            ["all","All opponents"],
            ["winning","You lead"],
            ["losing","They lead"],
            ["draws","With draws"],
          ].map(([value,label])=>(
            <button key={value} className={filter===value?"active":""} onClick={()=>setFilter(value)}>{label}</button>
          ))}
        </div>

        {loading ? <div className="opponent-empty">Loading your game history…</div> :
          filtered.length === 0 ? <div className="opponent-empty">No matching opponents found.</div> :
          <div className="opponent-table-wrap">
            <table className="opponent-table">
              <thead><tr><th>Opponent</th><th>Games</th><th>Wins</th><th>Losses</th><th>Draws</th><th>Win rate</th><th></th></tr></thead>
              <tbody>
                {filtered.map(opponent=>{
                  const rate = opponent.games ? opponent.wins/opponent.games*100 : 0;
                  return (
                    <tr key={opponent.username} className={selected===opponent.username?"selected":""}>
                      <td className="opponent-name">{opponent.username}</td>
                      <td>{opponent.games}</td>
                      <td className="opponent-win">{opponent.wins}</td>
                      <td className="opponent-loss">{opponent.losses}</td>
                      <td>{opponent.draws}</td>
                      <td>{rate.toFixed(1)}%</td>
                      <td><button className="opponent-view" onClick={() => {
                        const next = selected === opponent.username ? null : opponent.username;
                        setSelected(next);
                        if (!next) setProfile(null);
                      }}>{selected === opponent.username ? "Close" : "Profile"}</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        }
      </section>

      {selected && (
        <section className="opponent-detail" ref={detailRef}>
          <div className="opponent-detail-title">
            <div><span>OPPONENT PROFILE</span><h2>{selected}</h2></div>
            <button onClick={()=>setSelected(null)}>Close</button>
          </div>
          <div className="opponent-detail-grid">
            <div><span>Chess.com name</span><strong>{profileLoading ? "Loading…" : profile?.display_name || selected}</strong></div>
            <div><span>Title / country</span><strong>{profile?.title || "Untitled"}{profile?.country ? ` · ${profile.country.toUpperCase()}` : ""}</strong></div>
            <div><span>Followers</span><strong>{profile?.followers?.toLocaleString() ?? "Unavailable"}</strong></div>
            <div><span>Joined Chess.com</span><strong>{profile?.joined ? new Date(profile.joined * 1000).getFullYear() : "Unavailable"}</strong></div>
            <div><span>Games played</span><strong>{activeOpponent?.games ?? "Unavailable"}</strong></div>
            <div><span>Your wins</span><strong className="opponent-win">{activeOpponent?.wins ?? "Unavailable"}</strong></div>
            <div><span>Your losses</span><strong className="opponent-loss">{activeOpponent?.losses ?? "Unavailable"}</strong></div>
            <div><span>Draws</span><strong>{activeOpponent?.draws ?? "Unavailable"}</strong></div>
            <div><span>As White</span><strong>{activeOpponent ? `${activeOpponent.whiteGames} games / ${activeOpponent.whiteWins} wins` : "Unavailable"}</strong></div>
            <div><span>As Black</span><strong>{activeOpponent ? `${activeOpponent.blackGames} games / ${activeOpponent.blackWins} wins` : "Unavailable"}</strong></div>
          </div>
          {profile?.url && <a className="opponent-profile-link" href={profile.url} target="_blank" rel="noreferrer">View Chess.com profile ↗</a>}
          {profileLoading && <p className="opponent-last-played">Loading public Chess.com profile…</p>}
          {profileError && <p className="opponent-profile-error">{profileError}</p>}
          <p className="opponent-last-played">Most recent game: {activeOpponent?.lastPlayed ? new Date(activeOpponent.lastPlayed).toLocaleDateString() : "Date unavailable"}</p>
        </section>
      )}

      <footer className="opponent-footer">
        {loading ? "Retrieving historical games…" : `${games.length.toLocaleString()} games processed · Statistics calculated from imported game results.`}
      </footer>
    </main>
  );
}
