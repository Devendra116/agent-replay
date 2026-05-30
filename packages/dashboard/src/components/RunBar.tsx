interface Props {
  runEnabled: boolean;
  busy: boolean;
  canFork: boolean;
  forkStepLabel?: string;
  onRun: () => void;
  onFork: () => void;
}

export default function RunBar({
  runEnabled,
  busy,
  canFork,
  forkStepLabel,
  onRun,
  onFork,
}: Props) {
  return (
    <div className="flex items-stretch gap-2 min-w-0">
      <button
        type="button"
        onClick={onFork}
        disabled={busy || !canFork}
        className={
          canFork
            ? "btn-fork shrink-0 px-4 text-[14px]"
            : "btn-ghost shrink-0 px-4 text-[14px] border border-[var(--border)]"
        }
        title={
          canFork
            ? forkStepLabel
              ? `Fork from ${forkStepLabel}`
              : "Fork from selected step"
            : "Select a step on the graph or timeline to fork"
        }
      >
        {busy ? "…" : `⑂ Fork${forkStepLabel ? ` @ ${forkStepLabel}` : ""}`}
      </button>
      <button
        type="button"
        onClick={onRun}
        disabled={busy || !runEnabled}
        className="btn-primary shrink-0 px-5 text-[14px]"
        title={
          runEnabled
            ? "Re-run workflow from the beginning with current code"
            : "Start server with --graph module:build_graph to enable run"
        }
      >
        {busy ? "Working…" : "▶ Re-run"}
      </button>
    </div>
  );
}
