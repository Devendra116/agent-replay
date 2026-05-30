import type { Step } from "../api/client";
import type { ViewTab } from "../utils/urlState";

interface Props {
  step: Step;
  stepIndex: number;
  totalSteps: number;
  tab: ViewTab;
  runEnabled: boolean;
  busy: boolean;
  onTab: (tab: ViewTab) => void;
  onFork: () => void;
  onRun?: () => void;
}

export default function DetailToolbar({
  step,
  stepIndex,
  totalSteps,
  tab,
  runEnabled,
  busy,
  onTab,
  onFork,
  onRun,
}: Props) {
  const n = step.step ?? stepIndex + 1;
  const node =
    step.node_name && step.node_name !== "fork" ? step.node_name : null;

  const tabs: { id: ViewTab; label: string }[] = [
    { id: "state", label: "State" },
    { id: "diff", label: "Diff" },
  ];

  return (
    <div className="shrink-0 border-b border-cyan-500/10 px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-3 bg-[var(--bg-elevated)] panel-glow">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] text-[var(--text-secondary)]">
          Checkpoint{" "}
          <span className="text-cyan-300 font-bold tabular-nums text-[15px]">{n}</span>
          <span className="text-[var(--text-faint)]"> / {totalSteps}</span>
          {node && (
            <>
              <span className="text-[var(--text-faint)]"> · </span>
              <span className="font-mono text-[12px] text-violet-300/80">{node}</span>
            </>
          )}
        </p>
        <p className="text-[11px] text-[var(--text-faint)] mt-1 font-mono truncate max-w-xl">
          {step.checkpoint_id}
        </p>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onFork}
          disabled={busy}
          className="btn-primary"
          title="Branch from this step"
        >
          ⊕ Fork
        </button>
        {runEnabled && onRun && (
          <button type="button" onClick={onRun} disabled={busy} className="btn-ghost border border-cyan-500/15">
            ▶ Run
          </button>
        )}
      </div>

      <div
        className="flex rounded-lg border border-cyan-500/15 p-0.5 bg-[var(--bg-code)]"
        role="tablist"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => onTab(t.id)}
            className={`px-3 py-1 text-[12px] rounded-md transition-all ${
              tab === t.id
                ? "tab-active"
                : "text-[var(--text-muted)] hover:text-cyan-300/80"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}
