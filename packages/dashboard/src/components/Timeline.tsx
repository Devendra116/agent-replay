import type { Step } from "../api/client";

interface Props {
  steps: Step[];
  selectedId: string | null;
  forkCountsByCheckpoint: Map<string, number>;
  onSelect: (checkpointId: string) => void;
}

function sourceChip(source: string | null): { label: string; className: string } {
  if (source === "input") return { label: "input", className: "chip--input" };
  if (source === "loop") return { label: "step", className: "chip--muted" };
  if (source === "fork") return { label: "fork", className: "chip--fork" };
  return { label: source ?? "—", className: "chip--muted" };
}

export default function Timeline({ steps, selectedId, forkCountsByCheckpoint, onSelect }: Props) {
  if (!steps.length) {
    return <p className="text-[13px] text-[var(--text-faint)] px-4 py-6">No steps yet</p>;
  }

  return (
    <ul className="relative py-2 pl-1">
      <div className="timeline-rail" aria-hidden />
      {steps.map((step, index) => {
        const active = step.checkpoint_id === selectedId;
        const forks = forkCountsByCheckpoint.get(step.checkpoint_id) ?? 0;
        const node =
          step.node_name && step.node_name !== "fork" ? step.node_name : null;
        const isLast = index === steps.length - 1;
        const src = sourceChip(step.source);

        return (
          <li key={step.checkpoint_id} className={isLast ? "" : "pb-0.5"}>
            <div
              className={`timeline-dot ${active ? "timeline-dot--active" : ""}`}
              aria-hidden
            />
            <button
              type="button"
              onClick={() => onSelect(step.checkpoint_id)}
              className={`w-full text-left pl-7 pr-3 py-2 rounded-lg transition-all ${
                active
                  ? "row-selected"
                  : "text-[var(--text-secondary)] hover:bg-cyan-500/5 hover:text-[var(--text-primary)]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-[13px] font-bold tabular-nums ${
                    active ? "text-cyan-300" : ""
                  }`}
                >
                  {step.step ?? index + 1}
                </span>
                <span className={`chip text-[9px] py-0 ${src.className}`}>{src.label}</span>
              </div>
              {(node || forks > 0) && (
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                  {node && (
                    <span className="text-[11px] text-violet-300/70 font-mono truncate">{node}</span>
                  )}
                  {forks > 0 && (
                    <span className="chip chip--fork text-[9px] py-0">
                      {forks}↗
                    </span>
                  )}
                </div>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
