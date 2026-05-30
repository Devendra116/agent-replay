import { useCallback, useState } from "react";
import type { ReplayReport, RestartResponse, Step } from "../api/client";
import { api } from "../api/client";

interface Props {
  threadId: string;
  step: Step | null;
  stepIndex: number;
  runEnabled: boolean;
  onRestarted: (newThreadId: string) => void;
  onStatus: (msg: string) => void;
}

type ReplayMode = "deterministic" | "regression";

export default function ReplayPanel({
  threadId,
  step,
  stepIndex,
  runEnabled,
  onRestarted,
  onStatus,
}: Props) {
  const [restarting, setRestarting] = useState(false);
  const [replaying, setReplaying] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [report, setReport] = useState<ReplayReport | null>(null);

  const handleRestart = useCallback(async () => {
    if (!step) return;
    setRestarting(true);
    try {
      const opts: Record<string, unknown> = {};
      if (stepIndex >= 0) opts.from_step = stepIndex;
      else opts.from_last = true;
      if (instruction.trim()) opts.instruction = instruction.trim();

      const res = await api.restartThread(threadId, opts);
      if (res.status === "completed") {
        onStatus(`Restarted from step ${stepIndex} → ${res.steps_executed} steps executed`);
        onRestarted(res.thread_id);
      } else if (res.status === "failed") {
        onStatus(`Restart failed: ${res.error}`);
      } else {
        onStatus("No-op: agent already finished at this step");
      }
    } catch (e) {
      onStatus(`Restart error: ${e}`);
    } finally {
      setRestarting(false);
    }
  }, [threadId, step, stepIndex, instruction, onRestarted, onStatus]);

  const handleReplay = useCallback(
    async (mode: ReplayMode) => {
      setReplaying(true);
      setReport(null);
      try {
        const res = await api.replayThread(threadId, mode);
        setReport(res);
        onStatus(res.summary);
      } catch (e) {
        onStatus(`Replay error: ${e}`);
      } finally {
        setReplaying(false);
      }
    },
    [threadId, onStatus],
  );

  const handleOpenReplay = useCallback(() => {
    if (report?.replay_thread_id) {
      onRestarted(report.replay_thread_id);
    }
  }, [report, onRestarted]);

  return (
    <div className="space-y-4">
      {/* Restart from here */}
      {runEnabled && step && (
        <div className="rounded-md border border-[var(--border)] bg-[var(--bg-base)] p-3">
          <h4 className="text-[12px] font-semibold text-[var(--text-secondary)] mb-2 flex items-center gap-1.5">
            <span className="text-[var(--accent)]">↻</span> Restart from step {stepIndex}
          </h4>
          <p className="text-[11px] text-[var(--text-faint)] mb-3 leading-relaxed">
            Re-run the workflow from this checkpoint with your current code.
            The original thread is preserved.
          </p>
          <div className="space-y-2">
            <input
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="Optional: inject new instruction…"
              className="input w-full text-[11px] font-mono"
            />
            <button
              type="button"
              disabled={restarting}
              onClick={handleRestart}
              className="btn-primary w-full text-[12px]"
            >
              {restarting ? "Restarting…" : `↻ Restart from step ${stepIndex}`}
            </button>
          </div>
        </div>
      )}

      {/* Replay modes */}
      <div className="rounded-md border border-[var(--border)] bg-[var(--bg-base)] p-3">
        <h4 className="text-[12px] font-semibold text-[var(--text-secondary)] mb-2 flex items-center gap-1.5">
          <span className="text-[var(--fork)]">▶</span> Replay & Test
        </h4>
        <div className="space-y-2">
          <div className="flex items-start gap-2">
            <button
              type="button"
              disabled={replaying}
              onClick={() => handleReplay("deterministic")}
              className="btn-ghost shrink-0 text-[11px] border border-[var(--border)] px-3"
            >
              {replaying ? "…" : "Deterministic"}
            </button>
            <p className="text-[10px] text-[var(--text-faint)] leading-relaxed pt-0.5">
              Fake LLM + Fake tools. Tests if your graph routing logic changed.
              No API calls.
            </p>
          </div>
          <div className="flex items-start gap-2">
            <button
              type="button"
              disabled={replaying || !runEnabled}
              onClick={() => handleReplay("regression")}
              className="btn-ghost shrink-0 text-[11px] border border-[var(--border)] px-3"
            >
              {replaying ? "…" : "Regression"}
            </button>
            <p className="text-[10px] text-[var(--text-faint)] leading-relaxed pt-0.5">
              Real LLM + Fake tools. Tests if a model/prompt change affects tool routing.
              Makes live API calls.
            </p>
          </div>
        </div>
      </div>

      {/* Divergence Report */}
      {report && (
        <div
          className={`rounded-md border p-3 ${
            report.passed
              ? "border-green-600/40 bg-green-950/20"
              : report.error
                ? "border-red-600/40 bg-red-950/20"
                : "border-yellow-600/40 bg-yellow-950/20"
          }`}
        >
          <div className="flex items-center gap-2 mb-2">
            <span className="text-[14px]">
              {report.passed ? "✓" : report.error ? "✗" : "⚠"}
            </span>
            <span
              className={`text-[12px] font-semibold ${
                report.passed
                  ? "text-green-400"
                  : report.error
                    ? "text-red-400"
                    : "text-yellow-400"
              }`}
            >
              {report.summary}
            </span>
          </div>

          {report.error && (
            <p className="text-[11px] text-red-300/80 font-mono">{report.error}</p>
          )}

          <div className="text-[11px] text-[var(--text-faint)] mt-1 flex items-center justify-between">
            <span>Mode: {report.mode} · {report.matched_steps}/{report.total_steps} steps matched</span>
            {report.replay_thread_id && (
              <button
                type="button"
                onClick={handleOpenReplay}
                className="text-[11px] text-[var(--accent)] hover:underline font-medium"
              >
                Open execution →
              </button>
            )}
          </div>

          {report.steps.filter((s) => !s.matched).length > 0 && (
            <div className="mt-3 space-y-2">
              {report.steps
                .filter((s) => !s.matched)
                .map((s) => (
                  <div
                    key={s.step_index}
                    className="rounded border border-yellow-700/30 bg-yellow-950/10 p-2"
                  >
                    <div className="text-[11px] font-medium text-yellow-300/80">
                      Step {s.step_index}{s.node_name ? ` (${s.node_name})` : ""}
                    </div>
                    <ul className="mt-1 space-y-0.5">
                      {s.differences.map((d, i) => {
                        const isRouting = d.startsWith("[routing]");
                        const isContent = d.startsWith("[content]");
                        const isArgs = d.startsWith("[args]");
                        const tagColor = isRouting
                          ? "text-red-400"
                          : isContent
                            ? "text-blue-400"
                            : isArgs
                              ? "text-amber-400"
                              : "text-yellow-200/60";
                        return (
                          <li key={i} className={`text-[10px] font-mono ${tagColor}`}>
                            • {d}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
