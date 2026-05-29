import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "./api/client";
import { useCapabilities, useDiff, useForks, useSteps, useStepState, useThreads } from "./hooks/useReplay";
import StateDiff from "./components/StateDiff";
import StepDetail from "./components/StepDetail";
import ThreadTree from "./components/ThreadTree";
import Timeline from "./components/Timeline";

type Tab = "state" | "diff";

export default function App() {
  const { threads, loading: threadsLoading, refresh: refreshThreads } = useThreads();
  const [selectedThread, setSelectedThread] = useState<string | null>(null);
  const [selectedCheckpoint, setSelectedCheckpoint] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("state");
  const [forking, setForking] = useState(false);
  const [running, setRunning] = useState(false);
  const capabilities = useCapabilities();

  const { steps, loading: stepsLoading, refresh: refreshSteps } = useSteps(selectedThread);
  const { state, loading: stateLoading } = useStepState(selectedThread, selectedCheckpoint);
  const { forks, refresh: refreshForks } = useForks(selectedThread);
  const [autoSelectLast, setAutoSelectLast] = useState(false);

  useEffect(() => {
    if (autoSelectLast && steps.length > 0 && !stepsLoading) {
      setSelectedCheckpoint(steps[steps.length - 1].checkpoint_id);
      setAutoSelectLast(false);
    }
  }, [autoSelectLast, steps, stepsLoading]);

  const allForks = useMemo(() => {
    const all: typeof forks = [];
    threads.forEach((t) => {
      api.listForks(t.thread_id).then((f) => {
        if (f.length) all.push(...f);
      });
    });
    return forks;
  }, [forks, threads]);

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

  const handleSelectThread = useCallback((tid: string) => {
    setSelectedThread(tid);
    setSelectedCheckpoint(null);
  }, []);

  const handleFork = useCallback(async () => {
    if (!selectedThread || !selectedCheckpoint) return;
    setForking(true);
    try {
      const res = await api.createFork(selectedThread, selectedCheckpoint);
      const newTid = res.config.configurable.thread_id;
      refreshThreads();
      refreshForks();
      setSelectedThread(newTid);
      setAutoSelectLast(true);
    } catch (e) {
      alert(`Fork failed: ${e}`);
    } finally {
      setForking(false);
    }
  }, [selectedThread, selectedCheckpoint, refreshThreads, refreshForks]);

  const handleRun = useCallback(async () => {
    if (!selectedThread) return;
    setRunning(true);
    try {
      await api.runThread(selectedThread);
      refreshThreads();
      refreshSteps();
      setAutoSelectLast(true);
    } catch (e) {
      alert(`Run failed: ${e}`);
    } finally {
      setRunning(false);
    }
  }, [selectedThread, refreshThreads, refreshSteps]);

  const handleForkAndRun = useCallback(async () => {
    if (!selectedThread || !selectedCheckpoint) return;
    setForking(true);
    setRunning(true);
    try {
      const forkRes = await api.createFork(selectedThread, selectedCheckpoint);
      const newTid = forkRes.config.configurable.thread_id;
      await api.runThread(newTid);
      refreshThreads();
      refreshForks();
      setSelectedThread(newTid);
      setAutoSelectLast(true);
    } catch (e) {
      alert(`Fork & Run failed: ${e}`);
    } finally {
      setForking(false);
      setRunning(false);
    }
  }, [selectedThread, selectedCheckpoint, refreshThreads, refreshForks]);

  return (
    <div className="h-screen flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between px-5 py-3 border-b border-zinc-800 bg-zinc-950/80 backdrop-blur shrink-0">
        <div className="flex items-center gap-3">
          <h1 className="text-base font-semibold tracking-tight">agent-replay</h1>
          <span className="text-[10px] font-mono text-zinc-600 bg-zinc-900 px-1.5 py-0.5 rounded">
            v0.1.0
          </span>
        </div>
        <button
          onClick={refreshThreads}
          className="text-xs text-zinc-400 hover:text-zinc-200 transition-colors px-2 py-1 rounded hover:bg-zinc-800"
        >
          Refresh
        </button>
      </header>

      {/* Body */}
      <div className="flex flex-1 min-h-0">
        {/* Left panel: Thread tree */}
        <aside className="w-56 shrink-0 border-r border-zinc-800 overflow-y-auto p-2">
          <h2 className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest px-3 py-2">
            Threads
          </h2>
          {threadsLoading ? (
            <p className="text-zinc-600 text-xs px-3 animate-pulse">Loading…</p>
          ) : (
            <ThreadTree
              threads={threads}
              forks={allForks}
              selectedThread={selectedThread}
              onSelectThread={handleSelectThread}
            />
          )}
        </aside>

        {/* Middle panel: Timeline */}
        <aside className="w-52 shrink-0 border-r border-zinc-800 overflow-y-auto p-2">
          <h2 className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest px-3 py-2">
            Steps
          </h2>
          {stepsLoading ? (
            <p className="text-zinc-600 text-xs px-3 animate-pulse">Loading…</p>
          ) : (
            <Timeline
              steps={steps}
              selectedId={selectedCheckpoint}
              onSelect={setSelectedCheckpoint}
            />
          )}
        </aside>

        {/* Right panel: Detail */}
        <main className="flex-1 overflow-y-auto p-5">
          {selectedCheckpoint ? (
            <>
              {/* Tab bar + fork button */}
              <div className="flex items-center justify-between mb-4">
                <div className="flex gap-1">
                  {(["state", "diff"] as Tab[]).map((t) => (
                    <button
                      key={t}
                      onClick={() => setTab(t)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors
                        ${tab === t ? "bg-zinc-800 text-zinc-100" : "text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800/50"}`}
                    >
                      {t === "state" ? "State" : "Diff"}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  {capabilities.run_enabled && (
                    <>
                      <button
                        onClick={handleRun}
                        disabled={running}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white transition-colors"
                      >
                        {running ? "Running…" : "Run"}
                      </button>
                      <button
                        onClick={handleForkAndRun}
                        disabled={forking || running}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white transition-colors"
                      >
                        {forking || running ? "Working…" : "Fork & Run"}
                      </button>
                    </>
                  )}
                  <button
                    onClick={handleFork}
                    disabled={forking}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white transition-colors"
                  >
                    {forking ? "Forking…" : "Fork from here"}
                  </button>
                </div>
              </div>

              {/* Content */}
              {tab === "state" ? (
                <StepDetail state={state} loading={stateLoading} />
              ) : (
                <div>
                  {prevCheckpoint ? (
                    <StateDiff diff={diff} loading={diffLoading} />
                  ) : (
                    <p className="text-zinc-500 text-sm">
                      This is the first step — no previous step to diff against.
                    </p>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="flex items-center justify-center h-full text-zinc-600 text-sm">
              {selectedThread
                ? "Select a step from the timeline to inspect."
                : "Select a thread to get started."}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
