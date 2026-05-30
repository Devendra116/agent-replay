import { useState, type MouseEvent } from "react";
import type { ThreadSummary, ThreadType } from "../api/client";
import { IconPencil } from "./icons";

interface Props {
  thread: ThreadSummary;
  selected: boolean;
  subtitle?: string;
  durationLabel?: string;
  threadType?: ThreadType;
  onSelect: () => void;
  onRename: (displayName: string) => Promise<void>;
}

export function threadLabel(thread: ThreadSummary): string {
  return thread.display_name || thread.thread_id;
}

const TYPE_BADGE: Record<ThreadType, { label: string; className: string } | null> = {
  workflow: null,
  branch: { label: "branch", className: "text-[var(--fork)]" },
  execution: { label: "execution", className: "text-[var(--accent)]" },
};

export default function ThreadRow({
  thread,
  selected,
  subtitle,
  durationLabel,
  threadType,
  onSelect,
  onRename,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(thread.display_name || "");

  const startEdit = (e: MouseEvent) => {
    e.stopPropagation();
    setName(thread.display_name || thread.thread_id);
    setEditing(true);
  };

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    await onRename(trimmed);
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="px-2 py-1.5" onClick={(e) => e.stopPropagation()}>
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void save();
            if (e.key === "Escape") setEditing(false);
          }}
          onBlur={() => void save()}
          className="input text-[12px] py-1"
        />
      </div>
    );
  }

  const resolvedType = threadType ?? thread.thread_type;
  const badge = TYPE_BADGE[resolvedType];

  return (
    <div
      className={`group relative w-full rounded-md transition-colors ${
        selected ? "row-active bg-[var(--bg-hover)]" : "hover:bg-[var(--bg-hover)]"
      }`}
    >
      <button type="button" onClick={onSelect} className="w-full text-left px-2.5 py-2 pr-8">
        <div className="flex items-center justify-between gap-2">
          <span
            className={`text-[13px] truncate ${
              selected ? "text-[var(--text-primary)] font-medium" : "text-[var(--text-secondary)]"
            }`}
          >
            {threadLabel(thread)}
          </span>
          <span className="text-[10px] text-[var(--text-faint)] tabular-nums font-mono shrink-0">
            {durationLabel ?? thread.checkpoint_count}
          </span>
        </div>
        {(subtitle || thread.thread_id) && (
          <p className="text-[11px] text-[var(--text-faint)] truncate mt-0.5 font-mono">
            {subtitle ?? thread.thread_id}
          </p>
        )}
        {badge && (
          <span className={`inline-block mt-1 text-[10px] font-medium ${badge.className}`}>
            {badge.label}
          </span>
        )}
      </button>
      <button
        type="button"
        onClick={startEdit}
        className="absolute right-1 top-1/2 -translate-y-1/2 p-1 rounded text-[var(--text-faint)] opacity-0 group-hover:opacity-100 hover:text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] transition-all"
        title="Rename"
        aria-label="Rename"
      >
        <IconPencil />
      </button>
    </div>
  );
}
