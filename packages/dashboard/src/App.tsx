import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "./api/client";
import {
  useAllForks,
  useCapabilities,
  useDiff,
  useSteps,
  useStepState,
  useThreads,
} from "./hooks/useReplay";
import ForkModal from "./components/ForkModal";
import GuidePanel from "./components/GuidePanel";
import RunModal from "./components/RunModal";
import StateDiff from "./components/StateDiff";
import StepDetail from "./components/StepDetail";
import ThreadRow, { threadLabel } from "./components/ThreadRow";
import Timeline from "./components/Timeline";

type Tab = "state" | "diff";

export default function App() {
  const { threads, loading: threadsLoading, refresh: refreshThreads } = useThreads();
  const { forks: allForks, loading: forksLoading, refresh: refreshAllForks } = useAllForks();
  const capabilities = useCapabilities();

  const [selectedThread, setSelectedThread] = useState<string | null>(null);
  const [selectedCheckpoint, setSelectedCheckpoint] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("diff");
  const [forking, setForking] = useState(false);
  const [running, setRunning] = useState(false);
  const [forkModalOpen, setForkModalOpen] = useState(false);
  const [runModalOpen, setRunModalOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [statusWarn, setStatusWarn] = useState(false);
  const [autoSelectLast, setAutoSelectLast] = useState(false);

  const { steps, loading: stepsLoading, refresh: refreshSteps } = useSteps(selectedThread);
  const { state, loading: stateLoading } = useStepState(selectedThread, selectedCheckpoint);

  const rootThreads = useMemo(
    () => threads.filter((t) => !t.is_fork),
    [threads],
  );

  const forkThreads = useMemo(() => {
    const byId = new Map(threads.map((t) => [t.thread_id, t]));
    return allForks
      .map((f) => byId.get(f.target_thread_id))
      .filter((t): t is NonNullable<typeof t> => Boolean(t));
  }, [threads, allForks]);

  const selectedThreadMeta = useMemo(
    () => threads.find((t) => t.thread_id === selectedThread) ?? null,
    [threads, selectedThread],
  );

  const forkMetaForSelected = useMemo(
    () => allForks.find((f) => f.target_thread_id === selectedThread) ?? null,
    [allForks, selectedThread],
  );

  const needsInstructionToRun =
    selectedThreadMeta?.is_fork === true && steps.length <= 1;

  useEffect(() => {
    if (autoSelectLast && steps.length > 0 && !stepsLoading) {
      setSelectedCheckpoint(steps[steps.length - 1].checkpoint_id);
      setTab("diff");
      setAutoSelectLast(false);
    }
  }, [autoSelectLast, steps, stepsLoading]);

  const prevCheckpoint = useMemo(() => {
    if (!selectedCheckpoint || !steps.length) return null;
    const idx = steps.findIndex((s) => s.checkpoint_id === selectedCheckpoint);
    return idx > 0 ? steps[idx - 1].checkpoint_id : null;
  }, [selectedCheckpoint, steps]);

  const { diff, loading: diffLoading } = useDiff(
    selectedThread,
    prevCheckpoint,
    selectedCheckpoint,
  );

  const refreshAll = useCallback(() => {
    refreshThreads();
    refreshAllForks();
    refreshSteps();
  }, [refreshThreads, refreshAllForks, refreshSteps]);

  const showStatus = useCallback((msg: string, warn = false) => {
    setStatusMsg(msg);
    setStatusWarn(warn);
  }, []);

  const handleSelectThread = useCallback((tid: string) => {
    setSelectedThread(tid);
    setSelectedCheckpoint(null);
    setStatusMsg(null);
    setStatusWarn(false);
  }, []);

  const handleRename = useCallback(
    async (threadId: string, displayName: string) => {
      await api.renameThread(threadId, displayName);
      refreshThreads();
      refreshAllForks();
    },
    [refreshThreads, refreshAllForks],
  );

  const navigateToThread = useCallback((tid: string) => {
    setSelectedThread(tid);
    setSelectedCheckpoint(null);
    setAutoSelectLast(true);
  }, []);

  const handleForkSubmit = useCallback(
    async (opts: { instruction: string; displayName: string; run: boolean }) => {
      if (!selectedThread || !selectedCheckpoint) return;
      setForking(true);
      setForkModalOpen(false);
      try {
        const res = await api.createFork(selectedThread, {
          checkpointId: selectedCheckpoint,
          displayName: opts.displayName.trim() || undefined,
          instruction: opts.instruction.trim() || undefined,
          run: opts.run && capabilities.run_enabled,
        });
        refreshAll();
        navigateToThread(res.thread_id);
        if (opts.run && res.run?.status === "no_op") {
          showStatus(
            res.run.message ||
              "Run did nothing — add an instruction, or fork from an earlier step.",
            true,
          );
        } else if (opts.run) {
          showStatus(
            `Done — Forks → "${res.display_name || res.thread_id}" → last step (${res.run?.checkpoints_after ?? "?"} steps)`,
          );
        } else {
          showStatus(`Fork created → ${res.display_name || res.thread_id}`);
        }
      } catch (e) {
        alert(`Fork failed: ${e}`);
      } finally {
        setForking(false);
      }
    },
    [
      selectedThread,
      selectedCheckpoint,
      capabilities.run_enabled,
      refreshAll,
      navigateToThread,
      showStatus,
    ],
  );

  const handleForkOnly = useCallback(async () => {
    if (!selectedThread || !selectedCheckpoint) return;
    setForking(true);
    try {
      const res = await api.createFork(selectedThread, {
        checkpointId: selectedCheckpoint,
      });
      refreshAll();
      navigateToThread(res.thread_id);
      showStatus(`Fork created → ${res.thread_id}`);
    } catch (e) {
      alert(`Fork failed: ${e}`);
    } finally {
      setForking(false);
    }
  }, [selectedThread, selectedCheckpoint, refreshAll, navigateToThread]);

  const handleRunClick = useCallback(() => {
    if (needsInstructionToRun) {
      setRunModalOpen(true);
      return;
    }
    void (async () => {
      if (!selectedThread) return;
      setRunning(true);
      try {
        const res = await api.runThread(selectedThread);
        refreshAll();
        if (res.status === "no_op") {
          setRunModalOpen(true);
          showStatus(res.message || "Run did nothing — add an instruction.", true);
        } else {
          setAutoSelectLast(true);
          showStatus(
            `Run completed (${res.checkpoints_before} → ${res.checkpoints_after} steps)`,
          );
        }
      } catch (e) {
        alert(`Run failed: ${e}`);
      } finally {
        setRunning(false);
      }
    })();
  }, [needsInstructionToRun, selectedThread, refreshAll, showStatus]);

  const handleRunWithInstruction = useCallback(
    async (instruction: string) => {
      if (!selectedThread) return;
      setRunning(true);
      setRunModalOpen(false);
      try {
        const res = await api.runThread(selectedThread, { instruction });
        refreshAll();
        if (res.status === "no_op") {
          showStatus(res.message || "Still no new steps.", true);
        } else {
          setAutoSelectLast(true);
          showStatus(
            `Run completed (${res.checkpoints_before} → ${res.checkpoints_after} steps)`,
          );
        }
      } catch (e) {
        alert(`Run failed: ${e}`);
      } finally {
        setRunning(false);
      }
    },
    [selectedThread, refreshAll, showStatus],
  );

  return (
    <div className="h-screen flex flex-col">
      <header className="flex items-center justify-between px-5 py-3 border-b border-zinc-800 bg-zinc-950/80 backdrop-blur shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-base font-semibold tracking-tight shrink-0">agent-replay</h1>
          {selectedThreadMeta && (
            <span className="text-xs text-zinc-500 truncate">
              {threadLabel(selectedThreadMeta)}
              {forkMetaForSelected && (
                <span className="text-amber-500/80 ml-1">
                  ← forked from {forkMetaForSelected.source_display_name || forkMetaForSelected.source_thread_id}
                </span>
              )}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={refreshAll}
          className="text-xs text-zinc-400 hover:text-zinc-200 transition-colors px-2 py-1 rounded hover:bg-zinc-800 shrink-0"
        >
          Refresh
        </button>
      </header>

      {statusMsg && (
        <div
          className={`px-5 py-2 text-xs flex justify-between border-b ${
            statusWarn
              ? "bg-amber-950/40 border-amber-900/50 text-amber-200"
              : "bg-emerald-950/40 border-emerald-900/50 text-emerald-300"
          }`}
        >
          <span>{statusMsg}</span>
          <button
            type="button"
            className={statusWarn ? "text-amber-500 hover:text-amber-300" : "text-emerald-500 hover:text-emerald-300"}
            onClick={() => {
              setStatusMsg(null);
              setStatusWarn(false);
            }}
          >
            ×
          </button>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        <aside className="w-64 shrink-0 border-r border-zinc-800 overflow-y-auto p-2 flex flex-col gap-4">
          <section>
            <h2 className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest px-3 py-1">
              Runs
            </h2>
            <p className="text-[10px] text-zinc-600 px-3 mb-1">Original executions</p>
            {threadsLoading ? (
              <p className="text-zinc-600 text-xs px-3 animate-pulse">Loading…</p>
            ) : rootThreads.length === 0 ? (
              <p className="text-zinc-600 text-xs px-3">No runs yet.</p>
            ) : (
              <div className="space-y-0.5">
                {rootThreads.map((t) => (
                  <ThreadRow
                    key={t.thread_id}
                    thread={t}
                    selected={t.thread_id === selectedThread}
                    onSelect={() => handleSelectThread(t.thread_id)}
                    onRename={(name) => handleRename(t.thread_id, name)}
                  />
                ))}
              </div>
            )}
          </section>

          <section>
            <h2 className="text-[10px] font-semibold text-amber-600/80 uppercase tracking-widest px-3 py-1">
              Forks
            </h2>
            <p className="text-[10px] text-zinc-600 px-3 mb-1">Separate branches</p>
            {forksLoading ? (
              <p className="text-zinc-600 text-xs px-3 animate-pulse">Loading…</p>
            ) : forkThreads.length === 0 ? (
              <p className="text-zinc-600 text-xs px-3">No forks yet.</p>
            ) : (
              <div className="space-y-0.5">
                {forkThreads.map((t) => {
                  const meta = allForks.find((f) => f.target_thread_id === t.thread_id);
                  const src = meta?.source_display_name || meta?.source_thread_id || "?";
                  return (
                    <ThreadRow
                      key={t.thread_id}
                      thread={t}
                      selected={t.thread_id === selectedThread}
                      badge="fork"
                      subtitle={`from ${src}`}
                      onSelect={() => handleSelectThread(t.thread_id)}
                      onRename={(name) => handleRename(t.thread_id, name)}
                    />
                  );
                })}
              </div>
            )}
          </section>
        </aside>

        <aside className="w-52 shrink-0 border-r border-zinc-800 overflow-y-auto p-2">
          <h2 className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest px-3 py-2">
            Steps
          </h2>
          {stepsLoading ? (
            <p className="text-zinc-600 text-xs px-3 animate-pulse">Loading…</p>
          ) : selectedThread ? (
            <>
              {selectedThreadMeta?.is_fork && steps.length === 1 && (
                <p className="text-[10px] text-amber-500/90 px-3 mb-2 leading-relaxed">
                  Copied snapshot only — agent already finished here. Click{" "}
                  <strong className="font-medium">Run</strong> or{" "}
                  <strong className="font-medium">Fork with instruction</strong> and type what to do
                  next (e.g. &quot;only Tokyo&quot;). Or fork from an earlier step on the parent run.
                </p>
              )}
              {steps.length > 1 && (
                <p className="text-[10px] text-emerald-500/80 px-3 mb-2">
                  Result is usually the last step ↓
                </p>
              )}
              <Timeline
                steps={steps}
                selectedId={selectedCheckpoint}
                onSelect={setSelectedCheckpoint}
              />
            </>
          ) : (
            <p className="text-zinc-600 text-xs px-3">Select a run or fork.</p>
          )}
        </aside>

        <main className="flex-1 overflow-y-auto p-5">
          {selectedCheckpoint ? (
            <>
              <div className="flex items-center justify-between mb-4 gap-2 flex-wrap">
                <div className="flex gap-1">
                  {(["state", "diff"] as Tab[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTab(t)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors
                        ${tab === t ? "bg-zinc-800 text-zinc-100" : "text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800/50"}`}
                    >
                      {t === "state" ? "State" : "Diff"}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2 flex-wrap">
                  {capabilities.run_enabled && (
                    <>
                      <button
                        type="button"
                        onClick={handleRunClick}
                        disabled={running}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white"
                      >
                        {running ? "Running…" : needsInstructionToRun ? "Run with instruction" : "Run"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setForkModalOpen(true)}
                        disabled={forking || running}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white"
                      >
                        Fork with instruction
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={handleForkOnly}
                    disabled={forking}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white"
                  >
                    {forking ? "Forking…" : "Fork only"}
                  </button>
                </div>
              </div>

              {tab === "state" ? (
                <StepDetail state={state} loading={stateLoading} />
              ) : prevCheckpoint ? (
                <StateDiff diff={diff} loading={diffLoading} />
              ) : (
                <p className="text-zinc-500 text-sm">First step — no previous step to diff.</p>
              )}
            </>
          ) : selectedThread ? (
            <div className="flex items-center justify-center h-full text-zinc-600 text-sm">
              Select a step from the timeline.
            </div>
          ) : (
            <GuidePanel runEnabled={capabilities.run_enabled} />
          )}
        </main>
      </div>

      <ForkModal
        open={forkModalOpen}
        busy={forking || running}
        onClose={() => setForkModalOpen(false)}
        onSubmit={handleForkSubmit}
      />
      <RunModal
        open={runModalOpen}
        busy={running}
        onClose={() => setRunModalOpen(false)}
        onSubmit={handleRunWithInstruction}
      />
    </div>
  );
}
