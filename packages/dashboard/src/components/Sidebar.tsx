import { useMemo, useState } from "react";
import type { ThreadSummary } from "../api/client";
import Logo from "./Logo";
import ThreadRow, { threadLabel } from "./ThreadRow";
import { formatRelativeTime } from "../utils/stepKind";

type SidebarFilter = "all" | "workflows" | "runs";

interface Props {
  threads: ThreadSummary[];
  selectedThreadId: string | null;
  loading: boolean;
  onSelect: (threadId: string) => void;
  onRename: (threadId: string, name: string) => Promise<void>;
  onHome: () => void;
}

interface WorkflowTree {
  workflow: ThreadSummary;
  branches: ThreadSummary[];
  executions: ThreadSummary[];
}

function shortId(id: string): string {
  return id.length > 12 ? id.slice(0, 12) + "…" : id;
}

function byCreatedDesc(a: ThreadSummary, b: ThreadSummary): number {
  return (b.created_at ?? "").localeCompare(a.created_at ?? "");
}

function sortTreeChildren(tree: WorkflowTree): WorkflowTree {
  return {
    ...tree,
    branches: [...tree.branches].sort(byCreatedDesc),
    executions: [...tree.executions].sort(byCreatedDesc),
  };
}

function formatCreatedAt(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  return formatRelativeTime(ms);
}

export default function Sidebar({
  threads,
  selectedThreadId,
  loading,
  onSelect,
  onRename,
  onHome,
}: Props) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<SidebarFilter>("all");
  const [expandedWorkflows, setExpandedWorkflows] = useState<Set<string> | null>(null);

  const trees = useMemo(() => {
    const byId = new Map(threads.map((t) => [t.thread_id, t]));
    const workflows: WorkflowTree[] = [];
    const orphanBranches: ThreadSummary[] = [];
    const orphanExecutions: ThreadSummary[] = [];

    const wfList = threads.filter((t) => t.thread_type === "workflow");
    const wfChildMap = new Map<string, { branches: ThreadSummary[]; executions: ThreadSummary[] }>();
    for (const wf of wfList) {
      wfChildMap.set(wf.thread_id, { branches: [], executions: [] });
    }

    for (const t of threads) {
      if (t.thread_type === "workflow") continue;
      let resolved = t.parent_id;
      const visited = new Set<string>();
      while (resolved && !wfChildMap.has(resolved)) {
        if (visited.has(resolved)) break;
        visited.add(resolved);
        const parent = byId.get(resolved);
        if (!parent?.parent_id) break;
        resolved = parent.parent_id;
      }
      if (resolved && wfChildMap.has(resolved)) {
        const bucket = wfChildMap.get(resolved)!;
        if (t.thread_type === "branch") bucket.branches.push(t);
        else bucket.executions.push(t);
      } else {
        if (t.thread_type === "branch") orphanBranches.push(t);
        else orphanExecutions.push(t);
      }
    }

    for (const wf of [...wfList].sort(byCreatedDesc)) {
      const children = wfChildMap.get(wf.thread_id)!;
      workflows.push(
        sortTreeChildren({
          workflow: wf,
          branches: children.branches,
          executions: children.executions,
        }),
      );
    }

    return {
      workflows,
      orphanBranches: [...orphanBranches].sort(byCreatedDesc),
      orphanExecutions: [...orphanExecutions].sort(byCreatedDesc),
    };
  }, [threads]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return trees;
    const matchThread = (t: ThreadSummary) =>
      threadLabel(t).toLowerCase().includes(q) || t.thread_id.toLowerCase().includes(q);

    const workflows = trees.workflows
      .map((tree) => {
        const wfMatch = matchThread(tree.workflow);
        const branches = tree.branches.filter(matchThread);
        const executions = tree.executions.filter(matchThread);
        if (wfMatch || branches.length || executions.length) {
          return {
            workflow: tree.workflow,
            branches: wfMatch ? tree.branches : branches,
            executions: wfMatch ? tree.executions : executions,
          };
        }
        return null;
      })
      .filter(Boolean) as WorkflowTree[];

    return {
      workflows,
      orphanBranches: trees.orphanBranches.filter(matchThread),
      orphanExecutions: trees.orphanExecutions.filter(matchThread),
    };
  }, [search, trees]);

  // Default-expand all workflows that have children
  const resolvedExpanded = useMemo(() => {
    if (expandedWorkflows !== null) return expandedWorkflows;
    const initial = new Set<string>();
    for (const tree of trees.workflows) {
      if (tree.branches.length > 0 || tree.executions.length > 0) {
        initial.add(tree.workflow.thread_id);
      }
    }
    return initial;
  }, [expandedWorkflows, trees]);

  const toggleWorkflow = (wfId: string) => {
    setExpandedWorkflows(() => {
      const next = new Set(resolvedExpanded);
      if (next.has(wfId)) next.delete(wfId);
      else next.add(wfId);
      return next;
    });
  };

  // Auto-expand a workflow if its child is selected
  const activeTree = useMemo(() => {
    if (!selectedThreadId) return null;
    return trees.workflows.find(
      (t) =>
        t.workflow.thread_id === selectedThreadId ||
        t.branches.some((b) => b.thread_id === selectedThreadId) ||
        t.executions.some((e) => e.thread_id === selectedThreadId),
    );
  }, [selectedThreadId, trees]);

  const isExpanded = (wfId: string) =>
    resolvedExpanded.has(wfId) || activeTree?.workflow.thread_id === wfId;

  const totalBranches = trees.workflows.reduce((n, t) => n + t.branches.length, 0) + trees.orphanBranches.length;
  const totalExecutions = trees.workflows.reduce((n, t) => n + t.executions.length, 0) + trees.orphanExecutions.length;

  return (
    <aside className="w-[270px] shrink-0 flex flex-col border-r border-[var(--border)] bg-[var(--bg-elevated)]">
      {/* Header */}
      <div className="shrink-0 px-3 py-3 border-b border-[var(--border)]">
        <button
          type="button"
          onClick={onHome}
          className="flex items-center gap-2.5 mb-3 w-full text-left rounded-md px-1 py-1 -mx-1 hover:bg-[var(--bg-hover)] transition-colors group"
          title="Back to home"
        >
          <Logo />
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-[var(--text-primary)] tracking-tight group-hover:text-[var(--accent)] transition-colors">
              Agent Replay
            </p>
            <p className="text-[10px] text-[var(--text-faint)]">Execution debugger</p>
          </div>
        </button>
        <input
          type="search"
          placeholder="Search threads…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="input text-[12px] py-1.5"
        />
      </div>

      {/* Filter tabs */}
      <div className="shrink-0 px-2 py-1.5 flex gap-1 border-b border-[var(--border)]">
        {(["all", "workflows", "runs"] as const).map((f) => {
          const count =
            f === "all"
              ? threads.length
              : f === "workflows"
                ? filtered.workflows.length
                : totalExecutions;
          const active = filter === f;
          return (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`flex-1 text-[10px] py-1 rounded transition-colors ${
                active
                  ? "bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium"
                  : "text-[var(--text-faint)] hover:text-[var(--text-secondary)]"
              }`}
            >
              {f === "all" ? "All" : f === "workflows" ? "Workflows" : "Runs"}
              <span className="ml-1 opacity-60">{count}</span>
            </button>
          );
        })}
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto px-1 py-1">
        {loading ? (
          <p className="text-[12px] text-[var(--text-faint)] px-2 py-3">Loading…</p>
        ) : filter === "workflows" ? (
          filtered.workflows.length === 0 ? (
            <p className="text-[12px] text-[var(--text-faint)] px-2 py-3">
              {search ? "No matches" : "No workflows yet."}
            </p>
          ) : (
            filtered.workflows.map((tree) => (
              <div key={tree.workflow.thread_id} className="mb-0.5">
                <div className="flex items-center gap-0.5">
                  <span className="w-5 h-5 flex items-center justify-center text-[10px] text-[var(--text-faint)] shrink-0">○</span>
                  <div className="flex-1 min-w-0">
                    <ThreadRow
                      thread={tree.workflow}
                      selected={tree.workflow.thread_id === selectedThreadId}
                      threadType="workflow"
                      durationLabel={tree.workflow.checkpoint_count > 0 ? `${tree.workflow.checkpoint_count} steps` : undefined}
                      subtitle={formatCreatedAt(tree.workflow.created_at) || tree.workflow.thread_id}
                      onSelect={() => onSelect(tree.workflow.thread_id)}
                      onRename={(n) => onRename(tree.workflow.thread_id, n)}
                    />
                  </div>
                </div>
              </div>
            ))
          )
        ) : filter === "runs" ? (
          (() => {
            const allRuns = [
              ...filtered.workflows.flatMap((tree) => tree.executions),
              ...filtered.orphanExecutions,
            ].sort(byCreatedDesc);
            if (allRuns.length === 0) {
              return (
                <p className="text-[12px] text-[var(--text-faint)] px-2 py-3">
                  {search ? "No matches" : "No runs yet. Re-run or replay a workflow."}
                </p>
              );
            }
            return allRuns.map((run) => (
              <ChildRow
                key={run.thread_id}
                thread={run}
                selected={run.thread_id === selectedThreadId}
                onSelect={() => onSelect(run.thread_id)}
                onRename={(n) => onRename(run.thread_id, n)}
              />
            ));
          })()
        ) : (
          /* "all" - the default tree view */
          filtered.workflows.length === 0 && filtered.orphanBranches.length === 0 && filtered.orphanExecutions.length === 0 ? (
            <p className="text-[12px] text-[var(--text-faint)] px-2 py-3">
              {search ? "No matches" : "No workflows yet. Run an agent to get started."}
            </p>
          ) : (
            <>
              {filtered.workflows.map((tree) => (
                <WorkflowNode
                  key={tree.workflow.thread_id}
                  tree={tree}
                  expanded={isExpanded(tree.workflow.thread_id)}
                  selectedThreadId={selectedThreadId}
                  onToggle={() => toggleWorkflow(tree.workflow.thread_id)}
                  onSelect={onSelect}
                  onRename={onRename}
                />
              ))}

              {filtered.orphanBranches.length > 0 && (
                <>
                  <div className="section-label mt-2">Orphan branches</div>
                  {filtered.orphanBranches.map((t) => (
                    <ChildRow
                      key={t.thread_id}
                      thread={t}
                      selected={t.thread_id === selectedThreadId}
                      onSelect={() => onSelect(t.thread_id)}
                      onRename={(n) => onRename(t.thread_id, n)}
                    />
                  ))}
                </>
              )}

              {filtered.orphanExecutions.length > 0 && (
                <>
                  <div className="section-label mt-2">Orphan executions</div>
                  {filtered.orphanExecutions.map((t) => (
                    <ChildRow
                      key={t.thread_id}
                      thread={t}
                      selected={t.thread_id === selectedThreadId}
                      onSelect={() => onSelect(t.thread_id)}
                      onRename={(n) => onRename(t.thread_id, n)}
                    />
                  ))}
                </>
              )}
            </>
          )
        )}
      </div>
    </aside>
  );
}

function WorkflowNode({
  tree,
  expanded,
  selectedThreadId,
  onToggle,
  onSelect,
  onRename,
}: {
  tree: WorkflowTree;
  expanded: boolean;
  selectedThreadId: string | null;
  onToggle: () => void;
  onSelect: (id: string) => void;
  onRename: (id: string, name: string) => Promise<void>;
}) {
  const wf = tree.workflow;
  const childCount = tree.branches.length + tree.executions.length;
  const isSelected = wf.thread_id === selectedThreadId;

  const handleSelectWorkflow = () => {
    onSelect(wf.thread_id);
    if (!expanded && childCount > 0) onToggle();
  };

  return (
    <div className="mb-1">
      {/* Workflow row */}
      <div className="flex items-center gap-0.5">
        {childCount > 0 ? (
          <button
            type="button"
            onClick={onToggle}
            className="w-5 h-5 flex items-center justify-center text-[10px] text-[var(--text-faint)] hover:text-[var(--text-secondary)] shrink-0"
          >
            {expanded ? "▾" : "▸"}
          </button>
        ) : (
          <span className="w-5 h-5 flex items-center justify-center text-[10px] text-[var(--text-faint)] shrink-0">
            ○
          </span>
        )}
        <div className="flex-1 min-w-0">
          <ThreadRow
            thread={wf}
            selected={isSelected}
            threadType="workflow"
            durationLabel={wf.checkpoint_count > 0 ? `${wf.checkpoint_count} steps` : undefined}
            subtitle={formatCreatedAt(wf.created_at) || undefined}
            onSelect={handleSelectWorkflow}
            onRename={(n) => onRename(wf.thread_id, n)}
          />
        </div>
      </div>

      {/* Collapsed fork summary */}
      {!expanded && childCount > 0 && (
        <button
          type="button"
          onClick={onToggle}
          className="ml-5 mt-0.5 flex items-center gap-1.5 px-2 py-1 text-[10px] rounded hover:bg-[var(--bg-hover)] transition-colors"
        >
          {tree.branches.length > 0 && (
            <span className="text-[var(--fork)] font-medium">
              ⑂ {tree.branches.length} branch{tree.branches.length !== 1 ? "es" : ""}
            </span>
          )}
          {tree.executions.length > 0 && (
            <span className="text-[var(--text-faint)]">
              ▶ {tree.executions.length} run{tree.executions.length !== 1 ? "s" : ""}
            </span>
          )}
        </button>
      )}

      {/* Children */}
      {expanded && childCount > 0 && (
        <div className="ml-2.5 pl-2.5 border-l-2 border-[var(--fork)] border-opacity-30">
          {tree.branches.length > 0 && (
            <>
              <p className="text-[9px] font-medium text-[var(--fork)] uppercase tracking-widest px-1 pt-1.5 pb-0.5">
                Branches ({tree.branches.length})
              </p>
              {tree.branches.map((b) => (
                <ChildRow
                  key={b.thread_id}
                  thread={b}
                  selected={b.thread_id === selectedThreadId}
                  onSelect={() => onSelect(b.thread_id)}
                  onRename={(n) => onRename(b.thread_id, n)}
                />
              ))}
            </>
          )}
          {tree.executions.length > 0 && (
            <>
              <p className="text-[9px] font-medium text-[var(--text-faint)] uppercase tracking-widest px-1 pt-1.5 pb-0.5">
                Runs ({tree.executions.length})
              </p>
              {tree.executions.map((e) => (
                <ChildRow
                  key={e.thread_id}
                  thread={e}
                  selected={e.thread_id === selectedThreadId}
                  onSelect={() => onSelect(e.thread_id)}
                  onRename={(n) => onRename(e.thread_id, n)}
                />
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function ChildRow({
  thread,
  selected,
  onSelect,
  onRename,
}: {
  thread: ThreadSummary;
  selected: boolean;
  onSelect: () => void;
  onRename: (name: string) => Promise<void>;
}) {
  const isBranch = thread.thread_type === "branch";
  const icon = isBranch ? "⑂" : "▶";
  const label = thread.display_name || shortId(thread.thread_id);
  const cpShort = thread.source_checkpoint_id?.slice(0, 8);

  return (
    <div
      className={`group relative flex items-start gap-1.5 rounded-md px-1.5 py-1.5 cursor-pointer transition-colors ${
        selected
          ? isBranch
            ? "bg-[var(--fork)] bg-opacity-10 ring-1 ring-[var(--fork)]"
            : "bg-[var(--bg-hover)] ring-1 ring-[var(--border-strong)]"
          : "hover:bg-[var(--bg-hover)]"
      }`}
      onClick={onSelect}
    >
      <span className={`${isBranch ? "text-[var(--fork)]" : "text-[var(--text-faint)]"} text-[12px] mt-0.5 shrink-0`}>{icon}</span>
      <div className="flex-1 min-w-0">
        <p
          className={`text-[12px] truncate ${
            selected ? "text-[var(--text-primary)] font-medium" : "text-[var(--text-secondary)]"
          }`}
        >
          {label}
        </p>
        <p className="text-[10px] text-[var(--text-faint)] font-mono truncate">
          {thread.checkpoint_count > 0 && (
            <span>{thread.checkpoint_count} steps</span>
          )}
          {cpShort && (
            <span>{thread.checkpoint_count > 0 ? " · " : ""}@ {cpShort}…</span>
          )}
          {formatCreatedAt(thread.created_at) && (
            <span>
              {(thread.checkpoint_count > 0 || cpShort) ? " · " : ""}
              {formatCreatedAt(thread.created_at)}
            </span>
          )}
        </p>
      </div>
    </div>
  );
}
