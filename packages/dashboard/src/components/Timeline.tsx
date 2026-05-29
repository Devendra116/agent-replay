import type { Step } from "../api/client";

interface Props {
  steps: Step[];
  selectedId: string | null;
  onSelect: (checkpointId: string) => void;
}

const SOURCE_COLORS: Record<string, string> = {
  input: "bg-blue-500",
  loop: "bg-emerald-500",
  fork: "bg-amber-500",
  update: "bg-purple-500",
};

export default function Timeline({ steps, selectedId, onSelect }: Props) {
  if (!steps.length) {
    return <p className="text-zinc-500 text-sm p-4">No steps recorded yet.</p>;
  }

  return (
    <div className="flex flex-col gap-0.5">
      {steps.map((step, i) => {
        const active = step.checkpoint_id === selectedId;
        const dot = SOURCE_COLORS[step.source ?? ""] ?? "bg-zinc-500";
        return (
          <button
            key={step.checkpoint_id}
            onClick={() => onSelect(step.checkpoint_id)}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors
              ${active ? "bg-zinc-800 ring-1 ring-zinc-600" : "hover:bg-zinc-800/60"}`}
          >
            {/* vertical connector + dot */}
            <div className="flex flex-col items-center w-3 shrink-0">
              {i > 0 && <div className="w-px h-2 bg-zinc-700" />}
              <div className={`w-2.5 h-2.5 rounded-full ${dot}`} />
              {i < steps.length - 1 && <div className="w-px h-2 bg-zinc-700" />}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="text-xs font-mono text-zinc-400">
                  step {step.step ?? "?"}
                </span>
                {step.node_name && step.node_name !== "fork" && (
                  <span className="text-xs px-1.5 py-0.5 rounded bg-zinc-700 text-zinc-200">
                    {step.node_name}
                  </span>
                )}
                <span className="text-xs px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
                  {step.source ?? "unknown"}
                </span>
              </div>
              <p className="text-[11px] text-zinc-500 truncate font-mono mt-0.5">
                {step.checkpoint_id.slice(0, 12)}…
              </p>
            </div>
          </button>
        );
      })}
    </div>
  );
}
