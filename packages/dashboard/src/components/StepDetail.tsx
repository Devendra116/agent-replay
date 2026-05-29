import type { StepState } from "../api/client";

interface Props {
  state: StepState | null;
  loading: boolean;
}

function JsonTree({ data, depth = 0 }: { data: unknown; depth?: number }) {
  if (data === null || data === undefined) {
    return <span className="text-zinc-500 italic">null</span>;
  }

  if (typeof data === "boolean") {
    return <span className="text-amber-400">{String(data)}</span>;
  }

  if (typeof data === "number") {
    return <span className="text-blue-400">{data}</span>;
  }

  if (typeof data === "string") {
    if (data.length > 300) {
      return <span className="text-emerald-400">"{data.slice(0, 300)}…"</span>;
    }
    return <span className="text-emerald-400">"{data}"</span>;
  }

  if (Array.isArray(data)) {
    if (data.length === 0) return <span className="text-zinc-500">[]</span>;
    return (
      <div className="pl-4 border-l border-zinc-800">
        {data.map((item, i) => (
          <div key={i} className="flex gap-1 py-0.5">
            <span className="text-zinc-600 text-xs shrink-0">{i}:</span>
            <JsonTree data={item} depth={depth + 1} />
          </div>
        ))}
      </div>
    );
  }

  if (typeof data === "object") {
    const entries = Object.entries(data as Record<string, unknown>);
    if (entries.length === 0) return <span className="text-zinc-500">{"{}"}</span>;
    return (
      <div className="pl-4 border-l border-zinc-800">
        {entries.map(([key, val]) => (
          <div key={key} className="flex gap-1 py-0.5">
            <span className="text-purple-400 shrink-0 text-sm">"{key}":</span>
            <JsonTree data={val} depth={depth + 1} />
          </div>
        ))}
      </div>
    );
  }

  return <span className="text-zinc-400">{String(data)}</span>;
}

export default function StepDetail({ state, loading }: Props) {
  if (loading) {
    return <p className="text-zinc-500 text-sm animate-pulse p-4">Loading state…</p>;
  }
  if (!state) {
    return <p className="text-zinc-500 text-sm p-4">Select a step to view its state.</p>;
  }

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-1">
          Metadata
        </h3>
        <div className="text-sm font-mono bg-zinc-900 rounded-lg p-3 overflow-auto max-h-32">
          <JsonTree data={state.metadata} />
        </div>
      </div>
      <div>
        <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-1">
          Channel Values
        </h3>
        <div className="text-sm font-mono bg-zinc-900 rounded-lg p-3 overflow-auto max-h-[60vh]">
          <JsonTree data={state.channel_values} />
        </div>
      </div>
    </div>
  );
}
