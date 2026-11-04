import { useEffect, useMemo, useState } from "react";
import "./PersonalizedTrainingPlan.css";
import { getConfiguredUsername } from "../services/appSettings";

const DEFAULT_USERNAME = "the_morningstar07";
const API_BASE = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api").replace(/\/$/, "");

type Phase = {
  name: string;
  accuracy?: number;
  cpl?: number;
  moves?: number;
  games?: number;
};

type DayProgress = { completed: boolean; note: string };
const progressKey = (username: string) => `chess-training-progress-${username}`;

function findArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object") return [];
  const obj = value as Record<string, unknown>;

  for (const key of ["phases", "phase_analytics", "results", "data", "items"]) {
    if (Array.isArray(obj[key])) return obj[key] as unknown[];
  }

  for (const nested of Object.values(obj)) {
    const found = findArray(nested);
    if (found.length) return found;
  }
  return [];
}

function getNumber(obj: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  }
  return undefined;
}

function normalizePhases(payload: unknown): Phase[] {
  const root = payload && typeof payload === "object"
    ? payload as Record<string, unknown>
    : {};
  const phaseValue = root.phases;
  const entries = Array.isArray(phaseValue)
    ? phaseValue.map((item) => ["", item] as const)
    : phaseValue && typeof phaseValue === "object"
      ? Object.entries(phaseValue as Record<string, unknown>)
      : findArray(payload).map((item) => ["", item] as const);

  return entries.flatMap(([phaseKey, item]) => {
    if (!item || typeof item !== "object") return [];
    const obj = item as Record<string, unknown>;
    const name = String(obj.phase ?? obj.phase_name ?? obj.name ?? obj.stage ?? phaseKey);
    if (!name) return [];

    return [{
      name,
      accuracy: getNumber(obj, ["accuracy", "average_accuracy", "accuracy_percent"]),
      cpl: getNumber(obj, ["average_cpl", "avg_cpl", "mean_cpl", "centipawn_loss"]),
      moves: getNumber(obj, ["analyzed_moves", "moves_analyzed", "move_count"]),
      games: getNumber(obj, ["analyzed_games", "games_analyzed", "game_count"]),
    }];
  });
}

function makePlan(focus: string) {
  return [
    "Solve 10 puzzles slowly. Identify your opponent's threat before choosing a move.",
    `Study 2 ${focus.toLowerCase()} positions. List candidate moves before checking the engine.`,
    "Play one 15+10 rapid game. Check checks, captures and threats before critical moves.",
    "Review one loss. Find the first major evaluation drop and explain what you missed.",
    "Solve 15 tactical puzzles. Calculate at least two moves ahead without moving the pieces.",
    `Study a model game and identify 3 positional ideas relevant to ${focus.toLowerCase()}.`,
    "Replay one analyzed game without the engine, then compare your decisions with its analysis.",
  ];
}

export default function PersonalizedTrainingPlan() {
  const [username, setUsername] = useState(DEFAULT_USERNAME);
  const [phases, setPhases] = useState<Phase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [aiAnswer, setAiAnswer] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [progress, setProgress] = useState<Record<number, DayProgress>>(() => {
    try {
      return JSON.parse(localStorage.getItem(progressKey(DEFAULT_USERNAME)) || "{}") as Record<number, DayProgress>;
    } catch {
      return {};
    }
  });
  const [progressUsername, setProgressUsername] = useState(DEFAULT_USERNAME);

  useEffect(() => {
    if (progressUsername === username) localStorage.setItem(progressKey(username), JSON.stringify(progress));
  }, [progress, progressUsername, username]);

  useEffect(() => {
    void getConfiguredUsername().then(value => {
      setProgress(JSON.parse(localStorage.getItem(progressKey(value)) || "{}") as Record<number, DayProgress>);
      setUsername(value);
      setProgressUsername(value);
    });
  }, []);

  useEffect(() => {
    let active = true;

    const loadPhases = () => fetch(`${API_BASE}/analysis/players/${encodeURIComponent(username)}/phases`)
      .then((response) => {
        if (!response.ok) throw new Error(`Phase analytics returned ${response.status}`);
        return response.json();
      })
      .then((data) => {
        if (active) setPhases(normalizePhases(data));
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Unable to load performance data.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    loadPhases();
    const poll = window.setInterval(loadPhases, 60_000);

    return () => { active = false; window.clearInterval(poll); };
  }, [username]);

  const weakest = useMemo(() => {
    const usable = phases.filter((phase) => phase.accuracy !== undefined || phase.cpl !== undefined);
    if (!usable.length) return undefined;

    return [...usable].sort((a, b) => {
      if (a.accuracy !== undefined && b.accuracy !== undefined) return a.accuracy - b.accuracy;
      if (a.cpl !== undefined && b.cpl !== undefined) return b.cpl - a.cpl;
      return a.accuracy !== undefined ? -1 : 1;
    })[0];
  }, [phases]);

  const focus = weakest?.name || "Tactical calculation";
  const plan = useMemo(() => makePlan(focus), [focus]);
  const completedDays = Object.values(progress).filter((day) => day.completed).length;

  async function personalizeWithAI() {
    setAiLoading(true);
    setAiError("");
    setAiAnswer("");

    const phaseEvidence = phases.length
      ? phases.map((phase) =>
          `${phase.name}: accuracy=${phase.accuracy ?? "not available"}%, average CPL=${phase.cpl ?? "not available"}, analyzed moves=${phase.moves ?? "not available"}, analyzed games=${phase.games ?? "not available"}`
        ).join("\n")
      : "No phase-level engine statistics are currently available.";

    const prompt = [
      "Create a practical chess coaching analysis and improve this player's 7-day training plan.",
      "Use only the supplied evidence for claims about the player's performance. Do not invent statistics, games, mistakes, or ratings.",
      "If the data is insufficient, clearly say so and give general exercises labelled as recommendations.",
      "Keep the answer specific, encouraging, and useful. Explain the weakest phase, give 3 focused improvement principles, and suggest how to measure progress.",
      "",
      `Player: ${username}`,
      `Suggested focus: ${focus}`,
      "Available performance evidence:",
      phaseEvidence,
      "",
      "Current seven-day practice schedule:",
      ...plan.map((task, index) => `Day ${index + 1}: ${task}`),
    ].join("\n");

    try {
      const response = await fetch(`${API_BASE}/coach/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: prompt,
          skill_level: "intermediate",
          game_context: "Personalized training plan based on local player phase analytics.",
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || data.message || `AI Coach returned ${response.status}`);
      }

      const answer = data.answer ?? data.response ?? data.message;
      if (typeof answer !== "string" || !answer.trim()) {
        throw new Error("The local AI returned an empty response.");
      }

      setAiAnswer(answer);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Unable to contact the local AI model.");
    } finally {
      setAiLoading(false);
    }
  }

  return (
    <section className="training-plan-panel">
      <div className="training-plan-heading">
        <div>
          <span className="training-eyebrow">PERSONAL DEVELOPMENT</span>
          <h2>Your 7-Day Training Plan</h2>
          <p>Practice recommendations based on your imported chess games.</p>
          <small>{completedDays} of 7 days completed · progress saved in this browser</small>
        </div>
        <span className="training-plan-icon">♞</span>
      </div>

      {loading ? (
        <p className="training-state">Analysing your phase performance…</p>
      ) : error ? (
        <p className="training-state training-error">
          {error}. Check that the backend is running and refresh the page.
        </p>
      ) : (
        <>
          <div className="training-focus-card">
            <span className="training-eyebrow">RECOMMENDED PRIORITY</span>
            <strong>{weakest ? weakest.name : "Build calculation consistency"}</strong>
            <p>
              {weakest?.accuracy !== undefined
                ? `Recorded accuracy: ${weakest.accuracy.toFixed(1)}%`
                : weakest?.cpl !== undefined
                  ? `Average centipawn loss: ${weakest.cpl.toFixed(1)}`
                  : "Phase-level engine data is not available yet. This starter plan focuses on calculation and game review."}
            </p>
            {weakest?.moves !== undefined && (
              <small>
                Based on {weakest.moves} analyzed moves
                {weakest.games !== undefined ? ` across ${weakest.games} games` : ""}.
              </small>
            )}
          </div>

          <div className="training-week-list">
            {plan.map((task, index) => (
              <article className="training-day" key={index}>
                <div className="training-day-number">{index + 1}</div>
                <div className="training-day-content">
                  <div className="training-day-meta">
                    <strong>Day {index + 1}</strong>
                    <span>{focus}</span>
                  </div>
                  <p>{task}</p>
                  <small>◷ {index === 2 ? "30–40 min" : "20–30 min"}</small>
                  <label className="training-progress-toggle">
                    <input
                      type="checkbox"
                      checked={progress[index + 1]?.completed ?? false}
                      onChange={(event) => setProgress((current) => ({
                        ...current,
                        [index + 1]: { completed: event.target.checked, note: current[index + 1]?.note ?? "" },
                      }))}
                    />
                    Mark this session complete
                  </label>
                  <label className="training-outcome-label" htmlFor={`training-outcome-${index + 1}`}>Result or reflection</label>
                  <textarea
                    id={`training-outcome-${index + 1}`}
                    rows={2}
                    value={progress[index + 1]?.note ?? ""}
                    onChange={(event) => setProgress((current) => ({
                      ...current,
                      [index + 1]: { completed: current[index + 1]?.completed ?? false, note: event.target.value },
                    }))}
                    placeholder="What did you learn?"
                  />
                </div>
              </article>
            ))}
          </div>

          <div className="training-ai-action">
            <div>
              <strong>Get your AI coaching analysis</strong>
              <p>Ask your local Qwen model to explain your performance and personalize this plan.</p>
            </div>
            <button onClick={personalizeWithAI} disabled={aiLoading}>
              {aiLoading ? "Generating analysis…" : "✦ Personalize with AI"}
            </button>
          </div>

          {aiError && <p className="training-state training-error">{aiError}</p>}

          {aiAnswer && (
            <div className="training-ai-result">
              <div className="training-ai-result-heading">
                <span>✦</span>
                <strong>Local AI Coach Analysis</strong>
                <small>Qwen · Ollama</small>
              </div>
              <div className="training-ai-answer">{aiAnswer}</div>
            </div>
          )}

          <p className="training-plan-note">
            Performance figures come from available phase analytics. Training exercises
            are recommendations; AI-generated explanations should be checked against
            engine analysis for concrete chess moves.
          </p>
        </>
      )}
    </section>
  );
}
