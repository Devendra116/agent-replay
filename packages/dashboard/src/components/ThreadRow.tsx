import { useState } from "react";
import type { ThreadSummary } from "../api/client";

interface Props {
  thread: ThreadSummary;
  selected: boolean;
  badge?: string;
  subtitle?: string;
  onSelect: () => void;
  onRename: (displayName: string) => Promise<void>;
}

export function threadLabel(thread: ThreadSummary): string {
  return thread.display_name || thread.thread_id;
}

export default function ThreadRow({
  thread,
  selected,
  badge,
  subtitle,
  onSelect,
  onRename,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(thread.display_name || "");

  const startEdit = (e: React.MouseEvent) => {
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

  return (
    <div
      className={`group rounded-lg transition-colors
        ${selected ? "bg-zinc-800 ring-1 ring-zinc-600" : "hover:bg-zinc-800/60"}`}
    >
      {editing ? (
        <div className="p-2 flex gap-1" onClick={(e) => e.stopPropagation()}>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void save();
              if (e.key === "Escape") setEditing(false);
            }}
            className="flex-1 min-w-0 text-xs bg-zinc-900 border border-zinc-600 rounded px-2 py-1 text-zinc-100"
          />
          <button
            type="button"
            onClick={() => void save()}
            className="text-xs px-2 py-1 rounded bg-zinc-700 hover:bg-zinc-600"
          >
            Save
          </button>
        </div>
      ) : (
        <button type="button" onClick={onSelect} className="w-full text-left px-3 py-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-medium truncate text-zinc-100">
                  {threadLabel(thread)}
                </span>
                {badge && (
                  <span className="text-[9px] font-semibold uppercase px-1 py-0.5 rounded bg-amber-900/50 text-amber-400 shrink-0">
                    {badge}
                  </span>
                )}
              </div>
              {thread.display_name && (
                <p className="text-[10px] font-mono text-zinc-500 truncate mt-0.5">
                  {thread.thread_id}
                </p>
              )}
              {subtitle && (
                <p className="text-[10px] text-zinc-500 mt-0.5 truncate">{subtitle}</p>
              )}
            </div>
            <span className="text-zinc-500 text-xs shrink-0">{thread.checkpoint_count} st</span>
          </div>
        </button>
      )}
      {!editing && (
        <button
          type="button"
          onClick={startEdit}
          title="Rename"
          className="opacity-0 group-hover:opacity-100 mx-3 -mt-1 mb-1 text-[10px] text-zinc-500 hover:text-zinc-300"
        >
          rename
        </button>
      )}
    </div>
  );
}
