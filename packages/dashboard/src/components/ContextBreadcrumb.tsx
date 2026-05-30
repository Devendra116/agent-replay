import type { ThreadSummary } from "../api/client";
import { threadLabel } from "./ThreadRow";

interface Props {
  thread: ThreadSummary | null;
  parentThread: ThreadSummary | null;
  stepNumber: number | null;
  onSelectThread: (threadId: string, stepId?: string | null) => void;
}

function CrumbSep() {
  return <span className="text-cyan-500/30 select-none font-light">/</span>;
}

export default function ContextBreadcrumb({
  thread,
  parentThread,
  stepNumber,
  onSelectThread,
}: Props) {
  if (!thread) return null;

  const currentLabel = threadLabel(thread);
  const typeLabel = thread.thread_type === "execution" ? "run" : thread.thread_type;

  if (!parentThread) {
    return (
      <nav
        className="flex items-center gap-1.5 text-[12px] min-w-0 flex-wrap"
        aria-label="Context"
      >
        <span className="text-[var(--text-faint)] font-medium">{typeLabel}</span>
        <CrumbSep />
        <button
          type="button"
          onClick={() => onSelectThread(thread.thread_id)}
          className="nav-link"
        >
          {currentLabel}
        </button>
        {stepNumber != null && (
          <>
            <CrumbSep />
            <button
              type="button"
              onClick={() => onSelectThread(thread.thread_id)}
              className="nav-link tabular-nums"
            >
              step {stepNumber}
            </button>
          </>
        )}
      </nav>
    );
  }

  const parentLabel = threadLabel(parentThread);
  const chipLabel = thread.thread_type === "execution" ? "run" : "fork";

  return (
    <nav
      className="flex items-center gap-1.5 text-[12px] min-w-0 flex-wrap"
      aria-label="Thread lineage"
    >
      <span className="text-[var(--text-faint)] font-medium">{parentThread.thread_type}</span>
      <CrumbSep />
      <button
        type="button"
        onClick={() =>
          onSelectThread(parentThread.thread_id, thread.source_checkpoint_id)
        }
        className="nav-link"
        title={parentThread.thread_id}
      >
        {parentLabel}
      </button>
      <span className={`chip ${chipLabel === "fork" ? "chip--fork" : ""} text-[9px] py-0`}>
        {chipLabel}
      </span>
      <span className="text-violet-400/50">→</span>
      <button
        type="button"
        onClick={() => onSelectThread(thread.thread_id)}
        className="nav-link"
      >
        {currentLabel}
      </button>
      {stepNumber != null && (
        <>
          <CrumbSep />
          <button
            type="button"
            onClick={() => onSelectThread(thread.thread_id)}
            className="nav-link tabular-nums"
          >
            step {stepNumber}
          </button>
        </>
      )}
    </nav>
  );
}
