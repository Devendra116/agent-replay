import type { ThreadSummary } from "../api/client";

interface Props {
  threads: ThreadSummary[];
  selectedCheckpointId: string | null;
  onSelectBranch: (targetThreadId: string) => void;
}

export default function BranchList({ threads, selectedCheckpointId, onSelectBranch }: Props) {
  const branches = threads.filter((t) => t.thread_type === "branch");

  if (!branches.length) {
    return (
      <p className="text-[12px] text-[var(--text-muted)] leading-relaxed">
        No branches from this execution yet. Use <strong className="font-medium text-[var(--text-secondary)]">Fork from here</strong> on any step.
      </p>
    );
  }

  const atStep = selectedCheckpointId
    ? branches.filter((t) => t.source_checkpoint_id === selectedCheckpointId)
    : [];
  const other = selectedCheckpointId
    ? branches.filter((t) => t.source_checkpoint_id !== selectedCheckpointId)
    : branches;

  return (
    <div className="space-y-3">
      {atStep.length > 0 && (
        <div>
          <p className="text-[10px] font-medium text-[var(--text-faint)] uppercase tracking-wider mb-1.5">
            From this step
          </p>
          <ul className="space-y-1">
            {atStep.map((t) => (
              <BranchRow key={t.thread_id} thread={t} onSelect={() => onSelectBranch(t.thread_id)} />
            ))}
          </ul>
        </div>
      )}
      {other.length > 0 && (
        <div>
          <p className="text-[10px] font-medium text-[var(--text-faint)] uppercase tracking-wider mb-1.5">
            {atStep.length > 0 ? "Other branches" : "All branches"}
          </p>
          <ul className="space-y-1">
            {other.map((t) => (
              <BranchRow key={t.thread_id} thread={t} onSelect={() => onSelectBranch(t.thread_id)} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function BranchRow({ thread, onSelect }: { thread: ThreadSummary; onSelect: () => void }) {
  const name = thread.display_name || thread.thread_id.slice(0, 12);
  const cpShort = thread.source_checkpoint_id?.slice(0, 8) ?? "—";
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        className="w-full text-left rounded-md border border-[var(--border)] px-2.5 py-2 hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)] transition-colors group"
      >
        <div className="flex items-center gap-2">
          <span className="text-[var(--fork)] text-[11px]">⑂</span>
          <span className="text-[12px] font-medium text-[var(--text-primary)] truncate flex-1">
            {name}
          </span>
        </div>
        <p className="text-[10px] text-[var(--text-faint)] font-mono mt-0.5 pl-5 truncate">
          from {thread.parent_id?.slice(0, 10) ?? "?"} @ {cpShort}…
        </p>
      </button>
    </li>
  );
}
