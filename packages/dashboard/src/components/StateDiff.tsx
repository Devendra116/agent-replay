import type { DiffResult } from "../api/client";

interface Props {
  diff: DiffResult | null;
  loading: boolean;
}

function formatValue(v: unknown): string {
  if (v === null || v === undefined) return "null";
  if (typeof v === "string") return v;
  if (typeof v === "object") {
    try {
      return JSON.stringify(v, null, 2);
    } catch {
      return String(v);
    }
  }
  return String(v);
}

interface MessageData {
  type?: string;
  content?: string;
  name?: string;
  tool_call_id?: string;
  tool_calls?: Array<{ name: string; args: Record<string, unknown> }>;
}

function MessageBubble({
  msg,
  variant,
}: {
  msg: MessageData;
  variant: "added" | "removed" | "existing";
}) {
  const type = msg.type || "unknown";
  const content = msg.content || "";
  const toolCalls = msg.tool_calls || [];

  const typeColor: Record<string, string> = {
    human: "text-blue-400",
    ai: "text-purple-400",
    tool: "text-amber-400",
    system: "text-gray-400",
  };

  const borderColor =
    variant === "added"
      ? "border-green-700/40 bg-green-950/15"
      : variant === "removed"
        ? "border-red-700/40 bg-red-950/15"
        : "border-[var(--border)] bg-[var(--bg-code)]";

  const prefix =
    variant === "added" ? "+" : variant === "removed" ? "−" : " ";
  const prefixColor =
    variant === "added"
      ? "text-green-400"
      : variant === "removed"
        ? "text-red-400"
        : "text-[var(--text-faint)]";

  return (
    <div className={`rounded border ${borderColor} p-2 text-[11px]`}>
      <div className="flex items-center gap-2 mb-1">
        <span className={`font-bold text-[10px] ${prefixColor}`}>{prefix}</span>
        <span className={`font-semibold uppercase text-[10px] tracking-wider ${typeColor[type] || "text-gray-400"}`}>
          {type}
        </span>
        {msg.name && (
          <span className="text-[var(--text-faint)] font-mono text-[10px]">
            ({msg.name})
          </span>
        )}
        {msg.tool_call_id && (
          <span className="text-[var(--text-faint)] font-mono text-[10px]">
            id:{msg.tool_call_id.slice(0, 12)}…
          </span>
        )}
      </div>
      {content && (
        <pre className="whitespace-pre-wrap break-all text-[var(--text-secondary)] font-mono text-[11px] leading-relaxed max-h-40 overflow-y-auto">
          {content}
        </pre>
      )}
      {toolCalls.length > 0 && (
        <div className="mt-1.5 space-y-1">
          {toolCalls.map((tc, i) => (
            <div key={i} className="rounded bg-[var(--bg-base)] px-2 py-1 text-[10px] font-mono">
              <span className="text-amber-400">{tc.name}</span>
              <span className="text-[var(--text-faint)]">(</span>
              <span className="text-[var(--text-secondary)]">
                {JSON.stringify(tc.args)}
              </span>
              <span className="text-[var(--text-faint)]">)</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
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
            <span className="text-[#86efac] break-all">{value}</span>
          </>
        )}
      </span>
    </div>
  );
}

function MessagesDiff({ change }: { change: Record<string, unknown> }) {
  const newMessages = (change.new_messages || []) as MessageData[];
  const oldMessages = (change.old_messages || []) as MessageData[];
  const added = (change.added || []) as MessageData[];
  const isAppend = change.type === "messages_appended";
  const existingCount = (change.existing_count as number) || 0;

  return (
    <div className="p-3 space-y-2">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[11px] font-medium text-[var(--text-secondary)]">messages</span>
        <span className="text-[10px] font-mono text-[var(--text-faint)]">
          {oldMessages.length} → {newMessages.length}
          {isAppend && (
            <span className="text-green-400 ml-1">+{added.length} new</span>
          )}
        </span>
      </div>

      {isAppend ? (
        <>
          {existingCount > 0 && (
            <div className="text-[10px] text-[var(--text-faint)] italic mb-1">
              {existingCount} existing message{existingCount !== 1 ? "s" : ""} unchanged
            </div>
          )}
          {added.map((msg, i) => (
            <MessageBubble key={`a-${i}`} msg={msg} variant="added" />
          ))}
        </>
      ) : (
        <div className="space-y-1.5">
          {(() => {
            const maxLen = Math.max(oldMessages.length, newMessages.length);
            const items = [];
            for (let i = 0; i < maxLen; i++) {
              const om = oldMessages[i];
              const nm = newMessages[i];
              if (om && nm && JSON.stringify(om) === JSON.stringify(nm)) {
                items.push(<MessageBubble key={`e-${i}`} msg={nm} variant="existing" />);
              } else {
                if (om) items.push(<MessageBubble key={`r-${i}`} msg={om} variant="removed" />);
                if (nm) items.push(<MessageBubble key={`a-${i}`} msg={nm} variant="added" />);
              }
            }
            return items;
          })()}
        </div>
      )}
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
          if (
            change.type === "messages_appended" ||
            change.type === "messages_changed"
          ) {
            return (
              <MessagesDiff key={`c-${k}`} change={change} />
            );
          }
          return (
            <div key={`c-${k}`} className="p-3">
              <div className="text-[11px] font-medium text-[var(--text-secondary)] mb-2">{k}</div>
              <div className="space-y-1">
                <div className="rounded border border-red-700/30 bg-red-950/10 p-2">
                  <span className="text-red-400 font-bold text-[10px] mr-1">−</span>
                  <pre className="inline whitespace-pre-wrap break-all text-[11px] font-mono text-[var(--text-secondary)]">
                    {formatValue(change.old)}
                  </pre>
                </div>
                <div className="rounded border border-green-700/30 bg-green-950/10 p-2">
                  <span className="text-green-400 font-bold text-[10px] mr-1">+</span>
                  <pre className="inline whitespace-pre-wrap break-all text-[11px] font-mono text-[var(--text-secondary)]">
                    {formatValue(change.new)}
                  </pre>
                </div>
              </div>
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
