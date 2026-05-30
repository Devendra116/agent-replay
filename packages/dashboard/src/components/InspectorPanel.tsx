import { useEffect, useState } from "react";
import type { DiffResult, Step, StepState, ThreadSummary } from "../api/client";
import type { ViewTab } from "../utils/urlState";
import {
  classifyStep,
  displayStepNumber,
  formatDuration,
  stepDurationMs,
} from "../utils/stepKind";
import { extractIo, estimateTokens } from "../utils/extractIo";
import BranchList from "./BranchList";
import ReplayPanel from "./ReplayPanel";
import StateDiff from "./StateDiff";
import StepDetail from "./StepDetail";

type InspectorTab = ViewTab | "io" | "prompt" | "branches" | "replay";

interface Props {
  step: Step;
  stepIndex: number;
  totalSteps: number;
  prevStep: Step | null;
  state: StepState | null;
  stateLoading: boolean;
  diff: DiffResult | null;
  diffLoading: boolean;
  tab: ViewTab;
  busy: boolean;
  onTab: (tab: ViewTab) => void;
  onFork: () => void;
  childThreads: ThreadSummary[];
  onSelectBranch: (targetThreadId: string) => void;
  isChildThread?: boolean;
  threadId: string;
  runEnabled: boolean;
  onRestarted: (newThreadId: string) => void;
  onStatus: (msg: string) => void;
}

function CodeBlock({ value }: { value: unknown }) {
  const text =
    typeof value === "string"
      ? value
      : JSON.stringify(value, null, 2) ?? "null";
  return (
    <pre className="code-block whitespace-pre-wrap break-all max-h-48 overflow-y-auto">
      {text}
    </pre>
  );
}

export default function InspectorPanel({
  step,
  stepIndex,
  totalSteps,
  prevStep,
  state,
  stateLoading,
  diff,
  diffLoading,
  tab,
  busy,
  onTab,
  onFork,
  childThreads,
  onSelectBranch,
  isChildThread = false,
  threadId,
  runEnabled,
  onRestarted,
  onStatus,
}: Props) {
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>(tab);

  useEffect(() => {
    setInspectorTab(tab);
  }, [tab, step.checkpoint_id]);

  const meta = classifyStep(step, stepIndex, totalSteps);
  const duration = stepDurationMs(step, prevStep);
  const io = extractIo(state);
  const tokens = estimateTokens(state);
  const stepNum = displayStepNumber(step, stepIndex, isChildThread);

  const setTab = (t: InspectorTab) => {
    setInspectorTab(t);
    if (t === "state" || t === "diff") onTab(t);
  };

  const branchCount = childThreads.filter((t) => t.thread_type === "branch").length;

  const mainTabs: { id: InspectorTab; label: string; badge?: number }[] = [
    { id: "state", label: "State" },
    { id: "diff", label: "Diff" },
    { id: "branches", label: "Branches", badge: branchCount || undefined },
    { id: "io", label: "I/O" },
    { id: "prompt", label: "Prompt" },
    { id: "replay", label: "Replay" },
  ];

  return (
    <div className="flex flex-col h-full min-h-0 overflow-hidden">
      <div className="shrink-0 inspector-section">
        <div className="flex items-start justify-between gap-2 mb-2">
          <div className="min-w-0">
            <p className="text-[11px] text-[var(--text-faint)] uppercase tracking-wider mb-0.5">
              {meta.kind}
            </p>
            <h2 className="text-[16px] font-semibold text-[var(--text-primary)] truncate">
              {meta.label}
            </h2>
          </div>
          <span className="text-[13px] text-[var(--text-muted)] font-mono tabular-nums shrink-0">
            {formatDuration(duration)}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 mb-3">
          <div className="rounded-md border border-[var(--border)] px-2 py-1.5">
            <p className="text-[11px] text-[var(--text-faint)]">Step</p>
            <p className="text-[14px] font-medium tabular-nums">
              {stepNum}
              <span className="text-[var(--text-faint)] font-normal"> / {totalSteps}</span>
            </p>
          </div>
          <div className="rounded-md border border-[var(--border)] px-2 py-1.5">
            <p className="text-[11px] text-[var(--text-faint)]">Tokens</p>
            <p className="text-[14px] font-medium tabular-nums font-mono">
              {tokens ? tokens.total.toLocaleString() : "—"}
            </p>
          </div>
          <div className="rounded-md border border-[var(--border)] px-2 py-1.5">
            <p className="text-[11px] text-[var(--text-faint)]">Node</p>
            <p className="text-[14px] font-medium truncate font-mono">
              {step.node_name ?? "—"}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onFork()}
          disabled={busy}
          className="btn-primary w-full text-[14px] py-2.5"
        >
          Fork from here
        </button>
        <p className="text-[12px] text-[var(--text-faint)] mt-2">
          Or use <span className="text-[var(--text-muted)]">⑂ Fork</span> /{" "}
          <span className="text-[var(--text-muted)]">▶ Run</span> in the header.
        </p>
      </div>

      <div className="shrink-0 px-4 py-2 flex gap-0.5 border-b border-[var(--border)] overflow-x-auto">
        {mainTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`tab shrink-0 ${inspectorTab === t.id ? "tab--active" : ""}`}
          >
            {t.label}
            {t.badge != null && t.badge > 0 && (
              <span className="ml-1 text-[10px] text-[var(--fork)] tabular-nums">{t.badge}</span>
            )}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {inspectorTab === "state" && <StepDetail state={state} loading={stateLoading} />}
        {inspectorTab === "diff" &&
          (prevStep ? (
            <StateDiff diff={diff} loading={diffLoading} />
          ) : (
            <p className="text-[13px] text-[var(--text-muted)]">
              Select step 2+ to view state changes from the previous checkpoint.
            </p>
          ))}
        {inspectorTab === "io" && (
          <div className="space-y-4">
            <div>
              <p className="text-[11px] font-medium text-[var(--text-faint)] mb-1.5 uppercase tracking-wider">
                Input
              </p>
              <CodeBlock value={io.input} />
            </div>
            <div>
              <p className="text-[11px] font-medium text-[var(--text-faint)] mb-1.5 uppercase tracking-wider">
                Output
              </p>
              <CodeBlock value={io.output} />
            </div>
            {io.toolCalls.length > 0 && (
              <div>
                <p className="text-[11px] font-medium text-[var(--text-faint)] mb-1.5 uppercase tracking-wider">
                  Tool calls
                </p>
                <CodeBlock value={io.toolCalls} />
              </div>
            )}
          </div>
        )}
        {inspectorTab === "prompt" && (
          <div>
            <p className="text-[11px] font-medium text-[var(--text-faint)] mb-1.5 uppercase tracking-wider">
              Prompt
            </p>
            {io.prompt ? (
              <pre className="code-block whitespace-pre-wrap">{io.prompt}</pre>
            ) : state?.metadata ? (
              <CodeBlock value={state.metadata} />
            ) : (
              <p className="text-[13px] text-[var(--text-muted)]">No prompt captured for this step.</p>
            )}
          </div>
        )}
        {inspectorTab === "branches" && (
          <BranchList
            threads={childThreads}
            selectedCheckpointId={step.checkpoint_id}
            onSelectBranch={onSelectBranch}
          />
        )}
        {inspectorTab === "replay" && (
          <ReplayPanel
            threadId={threadId}
            step={step}
            stepIndex={stepIndex}
            runEnabled={runEnabled}
            onRestarted={onRestarted}
            onStatus={onStatus}
          />
        )}
      </div>

      <div className="shrink-0 px-4 py-2 border-t border-[var(--border)]">
        <p className="text-[10px] font-mono text-[var(--text-faint)] truncate" title={step.checkpoint_id}>
          {step.checkpoint_id}
        </p>
      </div>
    </div>
  );
}
