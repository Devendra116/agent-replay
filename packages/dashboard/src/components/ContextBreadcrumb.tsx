import type { Fork, ThreadSummary } from "../api/client";
import { threadLabel } from "./ThreadRow";

interface Props {
  thread: ThreadSummary | null;
  forkMeta: Fork | null;
  stepNumber: number | null;
  onSelectThread: (threadId: string, stepId?: string | null) => void;
}

function CrumbSep() {
  return <span className="text-cyan-500/30 select-none font-light">/</span>;
}

export default function ContextBreadcrumb({
  thread,
  forkMeta,
  stepNumber,
  onSelectThread,
}: Props) {
  if (!thread) return null;

  const currentLabel = threadLabel(thread);

  if (!forkMeta) {
    return (
      <nav
        className="flex items-center gap-1.5 text-[12px] min-w-0 flex-wrap"
        aria-label="Context"
      >
        <span className="text-[var(--text-faint)] font-medium">run</span>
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

  const parentLabel =
    forkMeta.source_display_name || forkMeta.source_thread_id;

  return (
    <nav
      className="flex items-center gap-1.5 text-[12px] min-w-0 flex-wrap"
      aria-label="Fork lineage"
    >
      <span className="text-[var(--text-faint)] font-medium">run</span>
      <CrumbSep />
      <button
        type="button"
        onClick={() =>
          onSelectThread(forkMeta.source_thread_id, forkMeta.source_checkpoint_id)
        }
        className="nav-link"
        title={forkMeta.source_thread_id}
      >
        {parentLabel}
      </button>
      <span className="chip chip--fork text-[9px] py-0">fork</span>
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
