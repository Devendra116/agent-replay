import Logo from "./Logo";

interface Props {
  runEnabled: boolean;
}

export default function GuidePanel({ runEnabled }: Props) {
  return (
    <div className="flex-1 flex items-center justify-center p-12">
      <div className="max-w-sm text-center">
        <Logo className="w-10 h-10 mx-auto mb-5 rounded-lg" />
        <h2 className="text-[17px] font-semibold text-[var(--text-primary)] tracking-tight mb-2">
          Inspect. Replay. Fork.
        </h2>
        <p className="text-[13px] text-[var(--text-muted)] leading-relaxed mb-8">
          Time-travel debugger for AI agent executions. Visualize the DAG, scrub checkpoints, and
          branch reality from any step.
        </p>
        <div className="text-left space-y-2 rounded-lg border border-[var(--border)] p-4">
          {[
            ["Select an execution", "left sidebar"],
            ["Explore the graph", "click any node"],
            ["Scrub the timeline", "bottom panel"],
            ["Fork from here", "inspector → branch"],
          ].map(([title, hint], i) => (
            <div key={i} className="flex gap-3 items-baseline py-1">
              <span className="text-[11px] text-[var(--text-faint)] font-mono tabular-nums w-4">
                {i + 1}
              </span>
              <div>
                <p className="text-[13px] text-[var(--text-primary)]">{title}</p>
                <p className="text-[11px] text-[var(--text-faint)]">{hint}</p>
              </div>
            </div>
          ))}
        </div>
        {!runEnabled && (
          <code className="block mt-6 text-[11px] font-mono text-[var(--text-faint)] break-all">
            langgraph-replay dev --graph module:build_graph
          </code>
        )}
      </div>
    </div>
  );
}
