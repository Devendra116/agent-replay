import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api/client";
import type { ThreadSummary } from "./api/client";
import {
  useCapabilities,
  useDiff,
  useSteps,
  useStepState,
  useThreads,
} from "./hooks/useReplay";
import ExecutionGraph from "./components/ExecutionGraph";
import ResizableInspector from "./components/ResizableInspector";
import ForkModal from "./components/ForkModal";
import GuidePanel from "./components/GuidePanel";
import InspectorEmpty from "./components/InspectorEmpty";
import InspectorPanel from "./components/InspectorPanel";
import LoadingOverlay from "./components/LoadingOverlay";
import ReplayTimeline from "./components/ReplayTimeline";
import RunBar from "./components/RunBar";
import RunModal from "./components/RunModal";
import Sidebar from "./components/Sidebar";
import TimelineDock from "./components/TimelineDock";
import ViewModeToggle from "./components/ViewModeToggle";
import { usePanelLayout } from "./hooks/usePanelLayout";
import { formatRunStatus } from "./utils/runStatus";
import { displayStepNumber } from "./utils/stepKind";
import {
  parseReplayUrl,
  pushReplayUrl,
  replaceReplayUrl,
  type ReplayUrlState,
  type ViewTab,
} from "./utils/urlState";

export default function App() {
  const { threads, loading: threadsLoading, refresh: refreshThreads } = useThreads();
  const capabilities = useCapabilities();
  const panel = usePanelLayout();

  const initialUrl = useRef(parseReplayUrl());
  const [selectedThread, setSelectedThread] = useState<string | null>(initialUrl.current.thread);
  const [selectedCheckpoint, setSelectedCheckpoint] = useState<string | null>(
    initialUrl.current.step,
  );
  const [tab, setTab] = useState<ViewTab>(initialUrl.current.view);
  const [forkModalOpen, setForkModalOpen] = useState(false);
  const [forkPrefillInstruction, setForkPrefillInstruction] = useState("");
  const [forkTargetCheckpoint, setForkTargetCheckpoint] = useState<string | null>(null);
  const [forking, setForking] = useState(false);
  const [running, setRunning] = useState(false);
  const [runModalOpen, setRunModalOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [autoSelectLast, setAutoSelectLast] = useState(false);
  const urlReady = useRef(false);

  const { steps, loading: stepsLoading, refresh: refreshSteps } = useSteps(selectedThread);
  const inspectorCheckpoint = forkModalOpen
    ? forkTargetCheckpoint ?? selectedCheckpoint
    : selectedCheckpoint;
  const { state, loading: stateLoading } = useStepState(selectedThread, inspectorCheckpoint);

  const urlState: ReplayUrlState = useMemo(
    () => ({ thread: selectedThread, step: selectedCheckpoint, view: tab }),
    [selectedThread, selectedCheckpoint, tab],
  );

  const selectedThreadMeta = useMemo(
    () => threads.find((t) => t.thread_id === selectedThread) ?? null,
    [threads, selectedThread],
  );

  const isChildThread = selectedThreadMeta?.thread_type !== "workflow";

  // Child threads (branches + executions) of the selected thread
  const childThreadsOfSelected = useMemo(
    () => (selectedThread ? threads.filter((t) => t.parent_id === selectedThread) : []),
    [threads, selectedThread],
  );

  const forkCountsByCheckpoint = useMemo(() => {
    const m = new Map<string, number>();
    if (!selectedThread) return m;
    for (const t of childThreadsOfSelected) {
      if (t.source_checkpoint_id) {
        m.set(t.source_checkpoint_id, (m.get(t.source_checkpoint_id) ?? 0) + 1);
      }
    }
    return m;
  }, [childThreadsOfSelected, selectedThread]);

  const selectedStep = useMemo(
    () => steps.find((s) => s.checkpoint_id === selectedCheckpoint) ?? null,
    [steps, selectedCheckpoint],
  );

  const selectedStepIndex = useMemo(
    () =>
      selectedCheckpoint ? steps.findIndex((s) => s.checkpoint_id === selectedCheckpoint) : -1,
    [steps, selectedCheckpoint],
  );

  const prevStep = useMemo(
    () => (selectedStepIndex > 0 ? steps[selectedStepIndex - 1] : null),
    [steps, selectedStepIndex],
  );

  const syncUrl = useCallback(
    (state: ReplayUrlState, push = false) => {
      if (push) pushReplayUrl(state);
      else replaceReplayUrl(state);
    },
    [],
  );

  const navigate = useCallback(
    (threadId: string, stepId?: string | null, view?: ViewTab, push = false) => {
      setSelectedThread(threadId);
      setSelectedCheckpoint(stepId ?? null);
      if (view) setTab(view);
      setStatusMsg(null);
      syncUrl(
        {
          thread: threadId,
          step: stepId ?? null,
          view: view ?? tab,
        },
        push,
      );
    },
    [syncUrl, tab],
  );

  useEffect(() => {
    const onPop = () => {
      const parsed = parseReplayUrl();
      setSelectedThread(parsed.thread);
      setSelectedCheckpoint(parsed.step);
      setTab(parsed.view);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!urlReady.current) return;
    syncUrl(urlState);
  }, [urlState, syncUrl]);

  useEffect(() => {
    if (threadsLoading || urlReady.current) return;
    const parsed = parseReplayUrl();
    if (parsed.thread && threads.some((t) => t.thread_id === parsed.thread)) {
      setSelectedThread(parsed.thread);
      setSelectedCheckpoint(parsed.step);
      setTab(parsed.view);
    }
    urlReady.current = true;
    replaceReplayUrl({
      thread: parsed.thread,
      step: parsed.step,
      view: parsed.view,
    });
  }, [threadsLoading, threads]);

  useEffect(() => {
    if (stepsLoading || !selectedThread) return;
    if (selectedCheckpoint && steps.some((s) => s.checkpoint_id === selectedCheckpoint)) {
      return;
    }
    const parsed = parseReplayUrl();
    if (
      parsed.step &&
      parsed.thread === selectedThread &&
      steps.some((s) => s.checkpoint_id === parsed.step)
    ) {
      setSelectedCheckpoint(parsed.step);
      return;
    }
    if (autoSelectLast && steps.length > 0) {
      setSelectedCheckpoint(steps[steps.length - 1].checkpoint_id);
      setAutoSelectLast(false);
      return;
    }
    if (!selectedCheckpoint && steps.length > 0) {
      setSelectedCheckpoint(steps[steps.length - 1].checkpoint_id);
    }
  }, [autoSelectLast, steps, stepsLoading, selectedThread, selectedCheckpoint]);

  const prevCheckpoint = prevStep?.checkpoint_id ?? null;

  const { diff, loading: diffLoading } = useDiff(
    selectedThread,
    prevCheckpoint,
    selectedCheckpoint,
  );

  const refreshAll = useCallback(async () => {
    refreshThreads();
    refreshSteps();
  }, [refreshThreads, refreshSteps]);

  const showStatus = useCallback((msg: string) => {
    setStatusMsg(msg);
  }, []);

  const handleSelectThread = useCallback(
    (tid: string) => {
      navigate(tid, null, tab, true);
    },
    [navigate, tab],
  );

  const handleSelectBranch = useCallback(
    (targetThreadId: string) => {
      navigate(targetThreadId, null, tab, true);
    },
    [navigate, tab],
  );

  const handleSelectStep = useCallback(
    (checkpointId: string) => {
      if (!selectedThread) return;
      setSelectedCheckpoint(checkpointId);
      if (panel.viewMode === "graph") {
        panel.setViewMode("split");
      }
      syncUrl({ thread: selectedThread, step: checkpointId, view: tab }, true);
    },
    [selectedThread, tab, syncUrl, panel],
  );

  const handleTab = useCallback(
    (next: ViewTab) => {
      setTab(next);
      if (selectedThread) {
        syncUrl({ thread: selectedThread, step: selectedCheckpoint, view: next });
      }
    },
    [selectedThread, selectedCheckpoint, syncUrl],
  );

  const handleRename = useCallback(
    async (threadId: string, displayName: string) => {
      await api.renameThread(threadId, displayName);
      refreshThreads();
    },
    [refreshThreads],
  );

  const navigateToThread = useCallback((tid: string) => {
    setSelectedThread(tid);
    setSelectedCheckpoint(null);
    setAutoSelectLast(true);
    setTab("state");
  }, []);

  const openForkModal = useCallback(
    (instruction: unknown = "", checkpointId?: string) => {
      const text = typeof instruction === "string" ? instruction : "";
      const cp = checkpointId ?? selectedCheckpoint;
      if (!cp) {
        showStatus("Select a step on the graph or timeline to fork");
        return;
      }
      setSelectedCheckpoint(cp);
      if (panel.viewMode === "graph") {
        panel.setViewMode("split");
      }
      setForkTargetCheckpoint(cp);
      setForkPrefillInstruction(text);
      setForkModalOpen(true);
    },
    [selectedCheckpoint, showStatus, panel],
  );

  const forkStep = useMemo(() => {
    const cp = forkTargetCheckpoint ?? selectedCheckpoint;
    return cp ? steps.find((s) => s.checkpoint_id === cp) ?? null : null;
  }, [steps, forkTargetCheckpoint, selectedCheckpoint]);

  const forkStepIndex = useMemo(
    () => (forkStep ? steps.findIndex((s) => s.checkpoint_id === forkStep.checkpoint_id) : -1),
    [steps, forkStep],
  );

  const selectedStepNumber = useMemo(() => {
    if (!selectedStep || selectedStepIndex < 0) return null;
    return displayStepNumber(
      selectedStep,
      selectedStepIndex,
      isChildThread,
    );
  }, [selectedStep, selectedStepIndex, isChildThread]);

  const handleForkSubmit = useCallback(
    async (opts: {
      instruction: string;
      displayName: string;
      run: boolean;
    }) => {
      if (!selectedThread) return;
      const cpId = forkTargetCheckpoint ?? selectedCheckpoint;
      if (!cpId) return;
      const stepLabel = forkStep
        ? displayStepNumber(forkStep, forkStepIndex, false)
        : forkStepIndex + 1;
      setForking(true);
      setForkModalOpen(false);
      setForkTargetCheckpoint(null);
      try {
        const res = await api.createFork(selectedThread, {
          checkpointId: cpId,
          displayName: opts.displayName.trim() || undefined,
          instruction: opts.instruction.trim() || undefined,
          run: opts.run && capabilities.run_enabled,
        });
        await refreshAll();
        navigateToThread(res.thread_id);
        syncUrl({ thread: res.thread_id, step: null, view: "state" }, true);
        if (opts.run && res.run) {
          showStatus(
            res.run.status === "no_op"
              ? formatRunStatus(res.run)
              : `${formatRunStatus(res.run)} → ${res.display_name || res.thread_id}`,
          );
        } else {
          showStatus(`Branched from step ${stepLabel}`);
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
      forkTargetCheckpoint,
      forkStep,
      forkStepIndex,
      capabilities.run_enabled,
      refreshAll,
      navigateToThread,
      showStatus,
      syncUrl,
    ],
  );

  const executeRerun = useCallback(async () => {
    if (!selectedThread || !capabilities.run_enabled) {
      showStatus("Re-run requires: agent-replay dev --graph your_module:build_graph");
      return;
    }
    setRunning(true);
    try {
      const res = await api.restartThread(selectedThread, { from_step: 0 });
      await refreshAll();
      if (res.status === "completed") {
        navigateToThread(res.thread_id);
        syncUrl({ thread: res.thread_id, step: null, view: "state" }, true);
        showStatus(`Re-run completed: ${res.steps_executed} steps`);
      } else if (res.status === "failed") {
        showStatus(`Re-run failed: ${res.error}`);
      } else {
        showStatus("No-op: workflow already finished. Use Fork to restart from a specific step.");
      }
    } catch (e) {
      alert(`Re-run failed: ${e}`);
    } finally {
      setRunning(false);
    }
  }, [selectedThread, capabilities.run_enabled, refreshAll, showStatus, navigateToThread, syncUrl]);

  const handleRunWithInstruction = useCallback(
    async (instruction: string) => {
      if (!selectedThread) return;
      setRunning(true);
      setRunModalOpen(false);
      try {
        const res = await api.restartThread(selectedThread, {
          from_step: 0,
          instruction: instruction.trim() || undefined,
        });
        await refreshAll();
        if (res.status === "completed") {
          navigateToThread(res.thread_id);
          syncUrl({ thread: res.thread_id, step: null, view: "state" }, true);
          showStatus(`Re-run completed: ${res.steps_executed} steps`);
        } else {
          showStatus(res.error || "Re-run failed");
        }
      } catch (e) {
        alert(`Re-run failed: ${e}`);
      } finally {
        setRunning(false);
      }
    },
    [selectedThread, refreshAll, showStatus, navigateToThread, syncUrl],
  );

  const busy = forking || running;

  const jumpToLatestStep = useCallback(() => {
    if (steps.length > 0) {
      handleSelectStep(steps[steps.length - 1].checkpoint_id);
    }
  }, [steps, handleSelectStep]);

  const copyUrl = () => {
    const params = new URLSearchParams();
    if (selectedThread) params.set("thread", selectedThread);
    if (selectedCheckpoint) params.set("step", selectedCheckpoint);
    void navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}?${params}`);
    showStatus("Link copied");
  };

  return (
    <div className="h-screen flex flex-col bg-[var(--bg-base)]">
      {statusMsg && (
        <div className="shrink-0 px-4 py-2 text-[12px] flex justify-between items-center border-b border-[var(--border)] bg-[var(--bg-elevated)]">
          <span className="text-[var(--text-secondary)]">{statusMsg}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="text-[var(--text-faint)] hover:text-[var(--text-secondary)]"
            aria-label="Dismiss"
          >
            ×
          </button>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        <Sidebar
          threads={threads}
          selectedThreadId={selectedThread}
          loading={threadsLoading}
          onSelect={handleSelectThread}
          onRename={handleRename}
        />

        <div className="flex-1 flex flex-col min-w-0">
          <header className="shrink-0 border-b border-[var(--border)] bg-[var(--bg-elevated)]">
            <div className="flex items-center gap-4 px-4 py-2.5 min-h-[48px]">
              <p className="text-[14px] font-medium text-[var(--text-primary)] truncate min-w-[120px] max-w-[200px]">
                {selectedThreadMeta
                  ? selectedThreadMeta.display_name || selectedThreadMeta.thread_id
                  : "Select an execution"}
              </p>
              {selectedThread && (
                <ViewModeToggle mode={panel.viewMode} onChange={panel.setViewMode} />
              )}
              <div className="flex-1 min-w-0 flex justify-center">
                {selectedThread && (
                  <RunBar
                    runEnabled={capabilities.run_enabled}
                    busy={busy}
                    canFork={Boolean(selectedCheckpoint)}
                    forkStepLabel={
                      selectedStepNumber != null ? `step ${selectedStepNumber}` : undefined
                    }
                    onRun={executeRerun}
                    onFork={() => openForkModal("")}
                  />
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {selectedThread && steps.length > 0 && (
                  <button
                    type="button"
                    onClick={() => panel.setTimelineOpen(!panel.timelineOpen)}
                    className="btn-ghost text-[13px]"
                  >
                    {panel.timelineOpen ? "Hide timeline" : "Timeline"}
                  </button>
                )}
                <button type="button" onClick={copyUrl} className="btn-ghost text-[13px]">
                  Copy link
                </button>
                <button
                  type="button"
                  onClick={() => void refreshAll()}
                  className="btn-ghost text-[13px]"
                >
                  Refresh
                </button>
              </div>
            </div>
            {selectedThread && !capabilities.run_enabled && (
              <p className="px-4 pb-2 text-[12px] text-[var(--text-faint)]">
                Run disabled — start with{" "}
                <code className="font-mono text-[var(--text-muted)]">
                  agent-replay dev --graph module:build_graph
                </code>
              </p>
            )}
          </header>

          <div className="flex flex-1 min-h-0">
            <div className="flex-1 flex flex-col min-w-0 min-h-0">
              {!selectedThread ? (
                <GuidePanel runEnabled={capabilities.run_enabled} />
              ) : (
                <>
                  <div className="flex flex-1 min-h-0 min-w-0">
                    {panel.graphOpen && (
                      <div
                        className={`flex flex-col min-h-0 min-w-0 ${
                          panel.inspectorOpen ? "flex-1" : "flex-1 w-full"
                        }`}
                      >
                        {stepsLoading ? (
                          <div className="flex-1 flex items-center justify-center text-[15px] text-[var(--text-muted)]">
                            Loading execution…
                          </div>
                        ) : (
                          <ExecutionGraph
                            steps={steps}
                            selectedId={selectedCheckpoint}
                            forkCountsByCheckpoint={forkCountsByCheckpoint}
                            isChildThread={isChildThread}
                            onSelect={handleSelectStep}
                          />
                        )}
                      </div>
                    )}

                    {panel.inspectorOpen && selectedThread && (
                      <ResizableInspector
                        width={panel.inspectorWidth}
                        fullWidth={panel.viewMode === "inspector"}
                        onResize={panel.setInspectorWidth}
                        onClose={() => panel.setViewMode("graph")}
                      >
                        {selectedStep && selectedCheckpoint ? (
                          <InspectorPanel
                            step={selectedStep}
                            stepIndex={selectedStepIndex}
                            totalSteps={steps.length}
                            prevStep={prevStep}
                            state={state}
                            stateLoading={stateLoading}
                            diff={diff}
                            diffLoading={diffLoading}
                            tab={tab}
                            busy={busy}
                            onTab={handleTab}
                            onFork={() => openForkModal("", selectedCheckpoint ?? undefined)}
                            childThreads={childThreadsOfSelected}
                            onSelectBranch={handleSelectBranch}
                            isChildThread={isChildThread}
                            threadId={selectedThread!}
                            runEnabled={capabilities.run_enabled}
                            onRestarted={(newTid) => {
                              void refreshAll().then(() => {
                                navigateToThread(newTid);
                                syncUrl({ thread: newTid, step: null, view: "state" }, true);
                              });
                            }}
                            onStatus={showStatus}
                          />
                        ) : (
                          <InspectorEmpty
                            hasSteps={steps.length > 0}
                            onSelectLastStep={jumpToLatestStep}
                          />
                        )}
                      </ResizableInspector>
                    )}
                  </div>

                  {steps.length > 0 && (
                    <TimelineDock
                      open={panel.timelineOpen}
                      height={panel.timelineHeight}
                      onResize={panel.setTimelineHeight}
                      onOpenChange={panel.setTimelineOpen}
                    >
                      <ReplayTimeline
                        steps={steps}
                        selectedId={selectedCheckpoint}
                        isChildThread={isChildThread}
                        onSelect={handleSelectStep}
                      />
                    </TimelineDock>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      <ForkModal
        open={forkModalOpen}
        busy={forking}
        step={forkStep ?? selectedStep}
        stepIndex={forkStepIndex >= 0 ? forkStepIndex : selectedStepIndex >= 0 ? selectedStepIndex : 0}
        state={state}
        initialInstruction={forkPrefillInstruction}
        isChildThread={isChildThread}
        runEnabled={capabilities.run_enabled}
        onClose={() => {
          setForkModalOpen(false);
          setForkTargetCheckpoint(null);
        }}
        onSubmit={handleForkSubmit}
      />

      <RunModal
        open={runModalOpen}
        busy={running}
        onClose={() => setRunModalOpen(false)}
        onSubmit={handleRunWithInstruction}
      />

      <LoadingOverlay show={busy} />
    </div>
  );
}
