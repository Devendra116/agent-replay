import { useCallback, useRef } from "react";
import type { Step } from "../api/client";
import { classifyStep, displayStepNumber } from "../utils/stepKind";

interface Props {
  steps: Step[];
  selectedId: string | null;
  isChildThread?: boolean;
  onSelect: (checkpointId: string) => void;
}

export default function ReplayTimeline({
  steps,
  selectedId,
  isChildThread = false,
  onSelect,
}: Props) {
  const trackRef = useRef<HTMLDivElement>(null);

  const selectedIndex = steps.findIndex((s) => s.checkpoint_id === selectedId);
  const progress = steps.length > 1 ? Math.max(0, selectedIndex) / (steps.length - 1) : 0;

  const seek = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el || !steps.length) return;
      const rect = el.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const idx = Math.round(ratio * (steps.length - 1));
      onSelect(steps[idx].checkpoint_id);
    },
    [steps, onSelect],
  );

  const onTrackClick = (e: React.MouseEvent) => {
    seek(e.clientX);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!steps.length || selectedIndex < 0) return;
    if (e.key === "ArrowLeft" && selectedIndex > 0) {
      onSelect(steps[selectedIndex - 1].checkpoint_id);
    }
    if (e.key === "ArrowRight" && selectedIndex < steps.length - 1) {
      onSelect(steps[selectedIndex + 1].checkpoint_id);
    }
  };

  if (!steps.length) return null;

  return (
    <div className="px-4 py-3 flex flex-col gap-3" onKeyDown={onKeyDown} tabIndex={0}>
      <div className="flex items-center justify-between gap-4">
        <p className="text-[13px] text-[var(--text-muted)]">
          Scrub execution · use ← → keys
        </p>
        <span className="text-[13px] text-[var(--text-secondary)] tabular-nums font-mono shrink-0">
          Step {selectedIndex >= 0 ? selectedIndex + 1 : 0} / {steps.length}
        </span>
      </div>

      <div
        ref={trackRef}
        className="timeline-track h-2"
        onClick={onTrackClick}
        role="slider"
        aria-valuemin={0}
        aria-valuemax={steps.length - 1}
        aria-valuenow={Math.max(0, selectedIndex)}
        aria-label="Scrub execution timeline"
      >
        <div className="timeline-progress" style={{ width: `${progress * 100}%` }} />
        <div className="timeline-thumb !w-3.5 !h-3.5" style={{ left: `calc(${progress * 100}% - 7px)` }} />
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {steps.map((step, index) => {
          const meta = classifyStep(step, index, steps.length);
          const active = step.checkpoint_id === selectedId;
          return (
            <button
              key={step.checkpoint_id}
              type="button"
              onClick={() => onSelect(step.checkpoint_id)}
              className={`shrink-0 px-3 py-1.5 rounded-md text-[12px] font-medium transition-colors border ${
                active
                  ? "bg-[var(--bg-hover)] border-[var(--border-strong)] text-[var(--text-primary)]"
                  : "border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              }`}
              title={meta.label}
            >
              <span className="tabular-nums text-[var(--text-faint)] mr-1.5">
                {displayStepNumber(step, index, isChildThread)}
              </span>
              {meta.shortLabel}
            </button>
          );
        })}
      </div>
    </div>
  );
}
