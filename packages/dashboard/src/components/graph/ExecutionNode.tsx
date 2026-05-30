import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { formatDuration } from "../../utils/stepKind";

export interface ExecutionNodeData {
  label: string;
  kind: string;
  durationMs: number | null;
  stepNumber: number;
  selected: boolean;
  failed?: boolean;
  forkCount?: number;
  onSelect?: () => void;
}

function kindIcon(kind: string): string {
  switch (kind) {
    case "start":
      return "▶";
    case "tool":
      return "⚙";
    case "memory":
      return "◈";
    case "human":
      return "◎";
    case "retry":
      return "↻";
    case "fork":
      return "⑂";
    case "complete":
      return "✓";
    default:
      return "◇";
  }
}

function ExecutionNodeComponent({ data, selected }: NodeProps) {
  const d = data as unknown as ExecutionNodeData;
  const isSelected = selected || d.selected;

  return (
    <>
      <Handle type="target" position={Position.Left} className="!bg-transparent !border-0 !w-2 !h-2" />
      <div
        role="button"
        tabIndex={0}
        className={`graph-node ${isSelected ? "graph-node--selected" : ""} ${d.failed ? "graph-node--failed" : ""}`}
        onClick={(e) => {
          e.stopPropagation();
          d.onSelect?.();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            d.onSelect?.();
          }
        }}
      >
        <div className="flex items-center gap-2 mb-1.5">
          <span className="text-[11px] text-[var(--text-faint)] tabular-nums w-5">{d.stepNumber}</span>
          <span className="text-[12px] text-[var(--text-muted)]">{kindIcon(d.kind)}</span>
          <span className="text-[13px] font-medium text-[var(--text-primary)] truncate flex-1">
            {d.label}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 pl-7">
          <span className="text-[11px] text-[var(--text-faint)] font-mono tabular-nums">
            {formatDuration(d.durationMs)}
          </span>
          {d.forkCount != null && d.forkCount > 0 && (
            <span className="inline-flex items-center gap-0.5 text-[10px] text-[var(--fork)] font-semibold bg-[var(--fork)] bg-opacity-10 px-1.5 py-0.5 rounded-full">
              ⑂ {d.forkCount}
            </span>
          )}
        </div>
      </div>
      <Handle type="source" position={Position.Right} className="!bg-transparent !border-0 !w-2 !h-2" />
    </>
  );
}

export default memo(ExecutionNodeComponent);
