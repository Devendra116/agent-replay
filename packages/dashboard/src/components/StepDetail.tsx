import { useState } from "react";
import type { StepState } from "../api/client";

interface Props {
  state: StepState | null;
  loading: boolean;
}

function JsonValue({ data }: { data: unknown }) {
  if (data === null || data === undefined) {
    return <span className="text-[var(--text-faint)] italic">null</span>;
  }
  if (typeof data === "string") {
    const text = data.length > 800 ? `${data.slice(0, 800)}…` : data;
    return (
      <span className="text-[#86efac] break-all whitespace-pre-wrap">
        &quot;{text}&quot;
      </span>
    );
  }
  if (typeof data === "number" || typeof data === "boolean") {
    return <span className="text-[#fcd34d]">{String(data)}</span>;
  }
  if (Array.isArray(data)) {
    return <JsonTree data={data} label={`Array(${data.length})`} defaultOpen={false} />;
  }
  if (typeof data === "object") {
    const keys = Object.keys(data as object);
    return <JsonTree data={data} label={`Object(${keys.length})`} defaultOpen={false} />;
  }
  return <span className="text-[var(--text-secondary)]">{String(data)}</span>;
}

function JsonTree({
  data,
  label,
  defaultOpen = false,
  depth = 0,
}: {
  data: unknown;
  label: string;
  defaultOpen?: boolean;
  depth?: number;
}) {
  const [open, setOpen] = useState(defaultOpen || depth < 1);

  if (data === null || data === undefined) {
    return (
      <div className="font-mono text-[13px]">
        <span className="text-[#7dd3fc]">{label}</span>
        <span className="text-[var(--text-faint)]">: </span>
        <span className="text-[var(--text-faint)] italic">null</span>
      </div>
    );
  }

  if (typeof data !== "object") {
    return (
      <div className="font-mono text-[13px] leading-relaxed">
        <span className="text-[#7dd3fc]">{label}</span>
        <span className="text-[var(--text-faint)]">: </span>
        <JsonValue data={data} />
      </div>
    );
  }

  const isArray = Array.isArray(data);
  const entries = isArray
    ? (data as unknown[]).map((v, i) => [String(i), v] as const)
    : Object.entries(data as Record<string, unknown>);

  if (entries.length === 0) {
    return (
      <div className="font-mono text-[13px]">
        <span className="text-[#7dd3fc]">{label}</span>
        <span className="text-[var(--text-faint)]">: {isArray ? "[]" : "{}"}</span>
      </div>
    );
  }

  return (
    <div className="font-mono text-[13px]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 w-full text-left py-0.5 rounded hover:bg-[var(--bg-hover)] group"
      >
        <span className="text-[var(--text-faint)] w-3 shrink-0 tabular-nums">
          {open ? "▾" : "▸"}
        </span>
        <span className="text-[#7dd3fc] font-medium">{label}</span>
        {!open && (
          <span className="text-[var(--text-faint)] truncate text-[12px]">
            {isArray ? `[${entries.length}]` : `{${entries.length} keys}`}
          </span>
        )}
      </button>
      {open && (
        <div className="pl-4 ml-1.5 border-l border-[var(--border)] space-y-0.5 mt-0.5 mb-1">
          {entries.map(([key, value]) => {
            const childLabel = isArray ? `[${key}]` : key;
            const isNested =
              value !== null &&
              typeof value === "object" &&
              (Array.isArray(value) ? value.length > 0 : Object.keys(value).length > 0);
            if (isNested) {
              return (
                <JsonTree
                  key={childLabel}
                  data={value}
                  label={childLabel}
                  defaultOpen={depth < 1}
                  depth={depth + 1}
                />
              );
            }
            return (
              <div key={childLabel} className="leading-relaxed py-0.5">
                <span className="text-[#7dd3fc]">{childLabel}</span>
                <span className="text-[var(--text-faint)]">: </span>
                <JsonValue data={value} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function StepDetail({ state, loading }: Props) {
  if (loading) {
    return <p className="text-[14px] text-[var(--text-muted)]">Loading state…</p>;
  }
  if (!state) return null;

  const values = state.channel_values ?? {};
  const topKeys = Object.keys(values);

  return (
    <div>
      <p className="text-[12px] font-medium text-[var(--text-faint)] mb-2 uppercase tracking-wider">
        State after
      </p>
      <div className="code-block space-y-1">
        {topKeys.length === 0 ? (
          <span className="text-[var(--text-faint)] italic">empty</span>
        ) : topKeys.length === 1 ? (
          <JsonTree
            data={values[topKeys[0]]}
            label={topKeys[0]}
            defaultOpen
          />
        ) : (
          topKeys.map((key) => (
            <JsonTree key={key} data={values[key]} label={key} defaultOpen />
          ))
        )}
      </div>
    </div>
  );
}
