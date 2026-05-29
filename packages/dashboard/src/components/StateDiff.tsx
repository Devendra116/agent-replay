import type { DiffResult } from "../api/client";

interface Props {
  diff: DiffResult | null;
  loading: boolean;
}

function DiffValue({ label, data }: { label: string; data: unknown }) {
  return (
    <div className="text-xs font-mono">
      <span className="text-zinc-500">{label}: </span>
      <span className="text-zinc-200 break-all">
        {typeof data === "object" ? JSON.stringify(data, null, 2) : String(data)}
      </span>
    </div>
  );
}

export default function StateDiff({ diff, loading }: Props) {
  if (loading) {
    return <p className="text-zinc-500 text-sm animate-pulse p-4">Computing diff…</p>;
  }
  if (!diff) {
    return (
      <p className="text-zinc-500 text-sm p-4">
        Select two consecutive steps to see the diff.
      </p>
    );
  }

  const addedKeys = Object.keys(diff.added);
  const removedKeys = Object.keys(diff.removed);
  const changedKeys = Object.keys(diff.changed);
  const unchangedKeys = diff.unchanged || [];

  const empty = !addedKeys.length && !removedKeys.length && !changedKeys.length;

  return (
    <div className="space-y-3">
      {empty && (
        <p className="text-zinc-500 text-sm">No changes between these steps.</p>
      )}

      {addedKeys.map((k) => (
        <div key={`a-${k}`} className="rounded-lg bg-emerald-950/40 border border-emerald-800/50 p-3">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] font-bold text-emerald-400 uppercase">+ added</span>
            <span className="text-sm font-mono text-emerald-300">{k}</span>
          </div>
          <DiffValue label="value" data={(diff.added as Record<string, unknown>)[k]} />
        </div>
      ))}

      {removedKeys.map((k) => (
        <div key={`r-${k}`} className="rounded-lg bg-red-950/40 border border-red-800/50 p-3">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] font-bold text-red-400 uppercase">− removed</span>
            <span className="text-sm font-mono text-red-300">{k}</span>
          </div>
          <DiffValue label="value" data={(diff.removed as Record<string, unknown>)[k]} />
        </div>
      ))}

      {changedKeys.map((k) => {
        const change = (diff.changed as Record<string, Record<string, unknown>>)[k];
        return (
          <div key={`c-${k}`} className="rounded-lg bg-amber-950/40 border border-amber-800/50 p-3">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] font-bold text-amber-400 uppercase">~ changed</span>
              <span className="text-sm font-mono text-amber-300">{k}</span>
            </div>
            {change.type === "messages_appended" ? (
              <div className="text-xs font-mono text-zinc-300">
                <span className="text-emerald-400">+{(change as any).count} message(s)</span> appended
              </div>
            ) : (
              <div className="space-y-1">
                <DiffValue label="old" data={change.old} />
                <DiffValue label="new" data={change.new} />
              </div>
            )}
          </div>
        );
      })}

      {unchangedKeys.length > 0 && (
        <div className="text-xs text-zinc-600">
          Unchanged: {unchangedKeys.join(", ")}
        </div>
      )}
    </div>
  );
}
