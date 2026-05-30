import { useMemo, useState } from "react";
import type { Fork, ThreadSummary } from "../api/client";
import { buildBranchEntries, branchSubtitle } from "../utils/forkThreads";
import Logo from "./Logo";
import ThreadRow, { threadLabel } from "./ThreadRow";

export type ExecutionFilter = "all" | "success" | "failed" | "running" | "forks";

interface Props {
  threads: ThreadSummary[];
  forks: Fork[];
  selectedThreadId: string | null;
  loading: boolean;
  onSelect: (threadId: string) => void;
  onRename: (threadId: string, name: string) => Promise<void>;
}

function executionStatus(thread: ThreadSummary): "success" | "running" | "failed" {
  if (thread.checkpoint_count === 0) return "running";
  return "success";
}

export default function Sidebar({
  threads,
  forks,
  selectedThreadId,
  loading,
  onSelect,
  onRename,
}: Props) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ExecutionFilter>("all");
  const [branchesExpanded, setBranchesExpanded] = useState(true);

  const rootThreads = useMemo(() => threads.filter((t) => !t.is_fork), [threads]);
  const branchEntries = useMemo(() => buildBranchEntries(threads, forks), [threads, forks]);

  const filteredRoots = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = rootThreads;

    if (filter === "success" || filter === "failed" || filter === "running") {
      list = list.filter((t) => executionStatus(t) === filter);
    }

    if (q) {
      list = list.filter(
        (t) =>
          threadLabel(t).toLowerCase().includes(q) ||
          t.thread_id.toLowerCase().includes(q),
      );
    }

    return list;
  }, [search, filter, rootThreads]);

  const filteredBranches = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = branchEntries;

    if (filter === "forks" || filter === "all") {
      /* show all branches in section */
    } else if (filter === "success" || filter === "failed" || filter === "running") {
      list = list.filter(({ thread }) => executionStatus(thread) === filter);
    }

    if (q) {
      list = list.filter(
        ({ thread, fork }) =>
          threadLabel(thread).toLowerCase().includes(q) ||
          thread.thread_id.toLowerCase().includes(q) ||
          fork.source_thread_id.toLowerCase().includes(q),
      );
    }

    return list;
  }, [search, filter, branchEntries]);

  const filters: { id: ExecutionFilter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "success", label: "Success" },
    { id: "running", label: "Running" },
    { id: "forks", label: "Branches" },
  ];

  const showOnlyBranches = filter === "forks";

  return (
    <aside className="w-[260px] shrink-0 flex flex-col border-r border-[var(--border)] bg-[var(--bg-elevated)]">
      <div className="shrink-0 px-3 py-3 border-b border-[var(--border)]">
        <div className="flex items-center gap-2.5 mb-3">
          <Logo />
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-[var(--text-primary)] tracking-tight">
              Agent Replay
            </p>
            <p className="text-[10px] text-[var(--text-faint)]">Execution debugger</p>
          </div>
        </div>
        <input
          type="search"
          placeholder="Search executions…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="input text-[12px] py-1.5"
        />
      </div>

      <div className="shrink-0 px-2 py-2 flex gap-1 flex-wrap border-b border-[var(--border)]">
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`px-2 py-0.5 text-[11px] rounded-md transition-colors ${
              filter === f.id
                ? "bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium"
                : "text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
            }`}
          >
            {f.label}
            {f.id === "forks" && forks.length > 0 && (
              <span className="ml-1 text-[var(--fork)] tabular-nums">{forks.length}</span>
            )}
          </button>
        ))}
      </div>

      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {!showOnlyBranches && (
          <>
            <div className="section-label shrink-0">Executions</div>
            <div className={`overflow-y-auto px-1.5 min-h-0 ${branchesExpanded ? "flex-1" : "flex-[2]"}`}>
              {loading ? (
                <p className="text-[12px] text-[var(--text-faint)] px-2 py-3">Loading…</p>
              ) : filteredRoots.length === 0 ? (
                <p className="text-[12px] text-[var(--text-faint)] px-2 py-3">
                  {search ? "No matches" : "No executions yet"}
                </p>
              ) : (
                filteredRoots.map((t) => (
                  <ExecutionListItem
                    key={t.thread_id}
                    thread={t}
                    selected={t.thread_id === selectedThreadId}
                    onSelect={() => onSelect(t.thread_id)}
                    onRename={(n) => onRename(t.thread_id, n)}
                  />
                ))
              )}
            </div>
          </>
        )}

        <div
          className={`shrink-0 border-t border-[var(--border)] flex flex-col min-h-[80px] ${
            showOnlyBranches ? "flex-1 max-h-none" : "max-h-[45%]"
          }`}
        >
          <button
            type="button"
            onClick={() => setBranchesExpanded((v) => !v)}
            className="section-label shrink-0 w-full flex items-center justify-between hover:bg-[var(--bg-hover)] transition-colors"
          >
            <span>
              Branches
              {forks.length > 0 && (
                <span className="ml-1.5 text-[var(--fork)] font-mono tabular-nums normal-case tracking-normal">
                  {forks.length}
                </span>
              )}
            </span>
            <span className="text-[var(--text-faint)] text-[10px]">{branchesExpanded ? "▾" : "▸"}</span>
          </button>

          {branchesExpanded && (
            <div className="flex-1 overflow-y-auto px-1.5 pb-2 min-h-0">
              {loading ? (
                <p className="text-[12px] text-[var(--text-faint)] px-2 py-2">Loading…</p>
              ) : filteredBranches.length === 0 ? (
                <p className="text-[12px] text-[var(--text-faint)] px-2 py-2">
                  {search ? "No branches match" : "No branches yet — fork from any step"}
                </p>
              ) : (
                filteredBranches.map(({ thread, fork }) => (
                  <ExecutionListItem
                    key={fork.fork_id}
                    thread={thread}
                    selected={thread.thread_id === selectedThreadId}
                    isFork
                    subtitle={branchSubtitle(fork)}
                    onSelect={() => onSelect(thread.thread_id)}
                    onRename={(n) => onRename(thread.thread_id, n)}
                  />
                ))
              )}
            </div>
          )}
        </div>

      </div>
    </aside>
  );
}

function ExecutionListItem({
  thread,
  selected,
  isFork,
  subtitle,
  onSelect,
  onRename,
}: {
  thread: ThreadSummary;
  selected: boolean;
  isFork?: boolean;
  subtitle?: string;
  onSelect: () => void;
  onRename: (name: string) => Promise<void>;
}) {
  const status = executionStatus(thread);
  return (
    <div className="relative mb-0.5">
      <div className="absolute left-2 top-3 z-10">
        <span className={`status-dot status-dot--${status}`} title={status} />
      </div>
      <div className="pl-4">
        <ThreadRow
          thread={thread}
          selected={selected}
          isFork={isFork ?? thread.is_fork}
          subtitle={subtitle}
          durationLabel={
            thread.checkpoint_count > 0 ? `${thread.checkpoint_count} steps` : undefined
          }
          onSelect={onSelect}
          onRename={onRename}
        />
      </div>
    </div>
  );
}
