import type { DiffResult } from "../api/client";

interface Props {
  diff: DiffResult | null;
  loading: boolean;
}

function formatValue(v: unknown): string {
  if (v === null || v === undefined) return "null";
  if (typeof v === "string") return `"${v}"`;
  if (typeof v === "object") {
    try {
      const s = JSON.stringify(v, null, 2);
      return s.length > 200 ? `${s.slice(0, 200)}…` : s;
    } catch {
      return String(v);
    }
  }
  return String(v);
}

function DiffLine({
  prefix,
  fieldKey,
  value,
  variant,
}: {
  prefix: "+" | "−" | " ";
  fieldKey: string;
  value?: string;
  variant: "add" | "remove" | "ctx" | "change-old" | "change-new";
}) {
  const lineClass =
    variant === "add"
      ? "diff-line--add"
      : variant === "remove" || variant === "change-old"
        ? "diff-line--remove"
        : variant === "change-new"
          ? "diff-line--add"
          : "diff-line--ctx";

  const prefixColor =
    prefix === "+"
      ? "text-[var(--success)]"
      : prefix === "−"
        ? "text-[var(--danger)]"
        : "text-[var(--text-faint)]";

  return (
    <div className={`diff-line ${lineClass}`}>
      <span className={`w-4 shrink-0 select-none font-semibold ${prefixColor}`}>{prefix}</span>
      <span className="text-[var(--text-primary)]">
        <span className="text-[#7dd3fc]">{fieldKey}</span>
        {value !== undefined && (
          <>
            <span className="text-[var(--text-faint)]"> = </span>
            <span className="text-[#86efac]">{value}</span>
          </>
        )}
      </span>
    </div>
  );
}

export default function StateDiff({ diff, loading }: Props) {
  if (loading) {
    return <p className="text-[13px] text-[var(--text-muted)]">Computing diff…</p>;
  }
  if (!diff) {
    return (
      <p className="text-[13px] text-[var(--text-muted)]">
        Select two consecutive steps to compare state.
      </p>
    );
  }

  const addedKeys = Object.keys(diff.added);
  const removedKeys = Object.keys(diff.removed);
  const changedKeys = Object.keys(diff.changed);
  const unchangedKeys = diff.unchanged || [];
  const empty = !addedKeys.length && !removedKeys.length && !changedKeys.length;

  if (empty) {
    return <p className="text-[13px] text-[var(--text-muted)]">No state changes at this step.</p>;
  }

  return (
    <div className="rounded-md border border-[var(--border)] overflow-hidden">
      <div className="px-3 py-2 border-b border-[var(--border)] bg-[var(--bg-code)] flex items-center justify-between">
        <span className="text-[11px] font-medium text-[var(--text-secondary)]">State diff</span>
        <span className="text-[10px] font-mono text-[var(--text-faint)]">
          <span className="text-[var(--success)]">+{addedKeys.length}</span>
          {" "}
          <span className="text-[var(--danger)]">−{removedKeys.length}</span>
          {" "}
          <span className="text-[var(--warning)]">~{changedKeys.length}</span>
        </span>
      </div>

      <div className="divide-y divide-[var(--border)]">
        {addedKeys.map((k) => (
          <DiffLine
            key={`a-${k}`}
            prefix="+"
            fieldKey={k}
            value={formatValue((diff.added as Record<string, unknown>)[k])}
            variant="add"
          />
        ))}

        {removedKeys.map((k) => (
          <DiffLine
            key={`r-${k}`}
            prefix="−"
            fieldKey={k}
            value={formatValue((diff.removed as Record<string, unknown>)[k])}
            variant="remove"
          />
        ))}

        {changedKeys.map((k) => {
          const change = (diff.changed as Record<string, Record<string, unknown>>)[k];
          if (change.type === "messages_appended") {
            return (
              <div key={`c-${k}`}>
                <DiffLine prefix=" " fieldKey={k} variant="ctx" />
                <DiffLine
                  prefix="+"
                  fieldKey="messages"
                  value={`${(change as { count: number }).count} message(s) appended`}
                  variant="add"
                />
              </div>
            );
          }
          return (
            <div key={`c-${k}`}>
              <DiffLine prefix=" " fieldKey={k} variant="ctx" />
              <DiffLine
                prefix="−"
                fieldKey={k}
                value={formatValue(change.old)}
                variant="change-old"
              />
              <DiffLine
                prefix="+"
                fieldKey={k}
                value={formatValue(change.new)}
                variant="change-new"
              />
            </div>
          );
        })}
      </div>

      {unchangedKeys.length > 0 && (
        <div className="px-3 py-2 border-t border-[var(--border)] bg-[var(--bg-code)]">
          <p className="text-[11px] text-[var(--text-faint)] font-mono">
            {unchangedKeys.length} unchanged: {unchangedKeys.slice(0, 6).join(", ")}
            {unchangedKeys.length > 6 ? "…" : ""}
          </p>
        </div>
      )}
    </div>
  );
}
