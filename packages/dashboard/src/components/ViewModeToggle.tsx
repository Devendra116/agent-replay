import type { ViewMode } from "../hooks/usePanelLayout";

interface Props {
  mode: ViewMode;
  onChange: (mode: ViewMode) => void;
}

const MODES: { id: ViewMode; label: string }[] = [
  { id: "graph", label: "Graph" },
  { id: "split", label: "Both" },
  { id: "inspector", label: "Inspector" },
];

export default function ViewModeToggle({ mode, onChange }: Props) {
  return (
    <div
      className="inline-flex rounded-lg border border-[var(--border)] p-0.5 bg-[var(--bg-base)]"
      role="group"
      aria-label="Panel layout"
    >
      {MODES.map((m) => (
        <button
          key={m.id}
          type="button"
          onClick={() => onChange(m.id)}
          className={`px-3 py-1.5 text-[13px] font-medium rounded-md transition-colors ${
            mode === m.id
              ? "bg-[var(--bg-hover)] text-[var(--text-primary)] shadow-sm"
              : "text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
          }`}
          aria-pressed={mode === m.id}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}
