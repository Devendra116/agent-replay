import type { ThreadSummary, Fork } from "../api/client";

interface Props {
  threads: ThreadSummary[];
  forks: Fork[];
  selectedThread: string | null;
  onSelectThread: (threadId: string) => void;
}

export default function ThreadTree({
  threads,
  forks,
  selectedThread,
  onSelectThread,
}: Props) {
  const forkTargets = new Set(forks.map((f) => f.target_thread_id));
  const rootThreads = threads.filter((t) => !forkTargets.has(t.thread_id));

  function renderThread(thread: ThreadSummary, depth: number) {
    const active = thread.thread_id === selectedThread;
    const children = forks
      .filter((f) => f.source_thread_id === thread.thread_id)
      .map((f) => threads.find((t) => t.thread_id === f.target_thread_id))
      .filter(Boolean) as ThreadSummary[];

    return (
      <div key={thread.thread_id} style={{ paddingLeft: depth * 16 }}>
        <button
          onClick={() => onSelectThread(thread.thread_id)}
          className={`w-full text-left px-3 py-2 rounded-lg text-sm transition-colors
            ${active ? "bg-zinc-800 ring-1 ring-zinc-600" : "hover:bg-zinc-800/60"}`}
        >
          <div className="flex items-center justify-between">
            <span className="font-mono truncate">{thread.thread_id}</span>
            <span className="text-zinc-500 text-xs ml-2 shrink-0">
              {thread.checkpoint_count} steps
            </span>
          </div>
          {depth > 0 && (
            <span className="text-[10px] text-amber-500 font-semibold">FORK</span>
          )}
        </button>
        {children.map((c) => renderThread(c, depth + 1))}
      </div>
    );
  }

  if (!threads.length) {
    return <p className="text-zinc-500 text-sm p-4">No threads recorded yet.</p>;
  }

  return <div className="space-y-0.5">{rootThreads.map((t) => renderThread(t, 0))}</div>;
}
