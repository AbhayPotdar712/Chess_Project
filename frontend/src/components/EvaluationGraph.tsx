import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";
import type { GameReport } from "../types/chess";
import "./EvaluationGraph.css";

interface EvaluationGraphProps {
  report: GameReport;
}

export default function EvaluationGraph({ report }: EvaluationGraphProps) {
  const data = (report.moves || []).map((move) => ({
    ply: move.ply,
    move: `${move.move_number}.${move.color === "black" ? "..." : ""}`,
    san: move.played_move,
    evaluation:
      move.is_analyzed === false || move.score_after_cp == null
        ? null
        : move.score_after_cp,
    cpLoss: move.cp_loss,
    quality: move.move_quality,
    analyzed: move.is_analyzed !== false && move.score_after_cp != null,
  }));

  const evaluated = data.filter((point) => point.evaluation !== null);
  const maxAbs = Math.max(
    100,
    ...evaluated.map((point) => Math.abs(point.evaluation ?? 0))
  );
  const axisLimit = Math.ceil(maxAbs / 100) * 100;

  const largeSwings = data.filter(
    (point) => point.cpLoss !== null &&
      point.cpLoss !== undefined &&
      point.cpLoss >= 100
  );

  return (
    <section className="evaluation-graph">
      <div className="evaluation-heading">
        <div>
          <span className="evaluation-eyebrow">ENGINE PERFORMANCE</span>
          <h3>Evaluation Timeline</h3>
          <p>How the engine assessment changed across the game.</p>
        </div>
        <div className="evaluation-count">
          <strong>{evaluated.length}</strong>
          <span>evaluated moves</span>
        </div>
      </div>

      {evaluated.length === 0 ? (
        <div className="evaluation-empty">
          No move evaluations are available for this game yet.
        </div>
      ) : (
        <>
          <div className="evaluation-chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={data}
                margin={{ top: 15, right: 18, left: 8, bottom: 8 }}
              >
                <CartesianGrid
                  stroke="rgba(130, 165, 210, 0.13)"
                  strokeDasharray="4 4"
                />
                <XAxis
                  dataKey="ply"
                  tick={{ fill: "#91a8c7", fontSize: 10 }}
                  tickLine={false}
                  axisLine={{ stroke: "#344b69" }}
                  label={{
                    value: "Move (ply)",
                    position: "insideBottom",
                    offset: -3,
                    fill: "#91a8c7",
                    fontSize: 10,
                  }}
                />
                <YAxis
                  domain={[-axisLimit, axisLimit]}
                  tick={{ fill: "#91a8c7", fontSize: 10 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(value: number) =>
                    `${value > 0 ? "+" : ""}${(value / 100).toFixed(1)}`
                  }
                />
                <ReferenceLine
                  y={0}
                  stroke="#7b91ae"
                  strokeDasharray="5 5"
                />
                <Tooltip
                  contentStyle={{
                    background: "#0b1b31",
                    border: "1px solid #31577e",
                    borderRadius: 9,
                    color: "#eaf3ff",
                    fontSize: 12,
                  }}
                  labelStyle={{ color: "#83c7ff" }}
                  formatter={(value) => {
                    const numeric = Number(value);
                    const label = `${numeric > 0 ? "+" : ""}${(
                      numeric / 100
                    ).toFixed(2)} pawns`;
                    return [label, "Engine evaluation"];
                  }}
                  labelFormatter={(_label, items) => {
                    const point = items?.[0]?.payload;
                    return point
                      ? `Ply ${point.ply}: ${point.move} ${point.san}`
                      : "Position";
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="evaluation"
                  name="Evaluation"
                  stroke="#39a9ff"
                  strokeWidth={2.5}
                  dot={{ r: 2.5, fill: "#39a9ff", strokeWidth: 0 }}
                  activeDot={{ r: 6, fill: "#f3c66d" }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="evaluation-legend">
            <span><i className="legend-line" /> Engine evaluation</span>
            <span><i className="legend-zero" /> Equal position (0)</span>
            <span>Scores use White&apos;s perspective: positive favors White; negative favors Black.</span>
          </div>

          <div className="evaluation-insights">
            <div>
              <span className="evaluation-label">EVALUATED MOVES</span>
              <strong>{evaluated.length} / {data.length}</strong>
            </div>
            <div>
              <span className="evaluation-label">LARGE CPL LOSSES</span>
              <strong>{largeSwings.length}</strong>
            </div>
            <div>
              <span className="evaluation-label">LARGEST CPL LOSS</span>
              <strong>
                {largeSwings.length
                  ? `${Math.max(...largeSwings.map((point) => point.cpLoss ?? 0))} cp`
                  : "—"}
              </strong>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
