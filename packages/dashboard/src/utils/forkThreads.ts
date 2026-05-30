import type { Fork, ThreadSummary } from "../api/client";

export interface BranchEntry {
  fork: Fork;
  thread: ThreadSummary;
}

/** Map fork records to thread rows, synthesizing missing thread summaries from fork metadata. */
export function buildBranchEntries(threads: ThreadSummary[], forks: Fork[]): BranchEntry[] {
  const byId = new Map(threads.map((t) => [t.thread_id, t]));

  return forks.map((fork) => {
    const existing = byId.get(fork.target_thread_id);
    const thread: ThreadSummary = existing ?? {
      thread_id: fork.target_thread_id,
      display_name:
        fork.target_display_name ??
        `Branch · ${fork.target_thread_id.slice(0, 8)}`,
      is_fork: true,
      checkpoint_count: 0,
      latest_checkpoint_id: null,
      latest_step: null,
      latest_source: "fork",
    };
    return { fork, thread: { ...thread, is_fork: true } };
  });
}

export function branchSubtitle(fork: Fork): string {
  const from =
    fork.source_display_name || fork.source_thread_id.slice(0, 10);
  const at = fork.source_checkpoint_id.slice(0, 8);
  return `from ${from} @ ${at}…`;
}
