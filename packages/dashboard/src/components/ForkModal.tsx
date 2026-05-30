import { useEffect, useState } from "react";
import type { Step, StepState } from "../api/client";
import { displayStepNumber } from "../utils/stepKind";

type ForkTab = "branch" | "state" | "prompt" | "tool";

interface Props {
  open: boolean;
  busy: boolean;
  step: Step | null;
  stepIndex: number;
  state: StepState | null;
  initialInstruction?: string;
  isChildThread?: boolean;
  runEnabled: boolean;
  onClose: () => void;
  onSubmit: (opts: {
    instruction: string;
    displayName: string;
    run: boolean;
    statePatch?: string;
    promptOverride?: string;
    toolResultOverride?: string;
  }) => void;
}

export default function ForkModal({
  open,
  busy,
  step,
  stepIndex,
  state,
  initialInstruction = "",
  isChildThread = false,
  runEnabled,
  onClose,
  onSubmit,
}: Props) {
  const [tab, setTab] = useState<ForkTab>("branch");
  const [displayName, setDisplayName] = useState("");
  const [instruction, setInstruction] = useState("");
  const [stateJson, setStateJson] = useState("");
  const [promptOverride, setPromptOverride] = useState("");
  const [toolOverride, setToolOverride] = useState("");

  useEffect(() => {
    if (!open) return;
    setInstruction(initialInstruction);
    setDisplayName("");
    setPromptOverride("");
    setToolOverride("");
    setTab("branch");
    if (state) {
      setStateJson(JSON.stringify(state.channel_values ?? {}, null, 2));
    }
  }, [open, initialInstruction, state]);

  if (!open || !step) return null;

  const stepNum = displayStepNumber(step, stepIndex, isChildThread);
  const checkpointShort = step.checkpoint_id.slice(0, 12);

  const tabs: { id: ForkTab; label: string }[] = [
    { id: "branch", label: "Branch" },
    { id: "state", label: "State" },
    { id: "prompt", label: "Prompt" },
    { id: "tool", label: "Tool result" },
  ];

  const handleSubmit = (run: boolean) => {
    onSubmit({
      instruction: instruction.trim(),
      displayName: displayName.trim(),
      run: run && runEnabled,
      statePatch: tab === "state" ? stateJson : undefined,
      promptOverride: tab === "prompt" ? promptOverride : undefined,
      toolResultOverride: tab === "tool" ? toolOverride : undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-labelledby="fork-title"
      >
        <div className="px-5 py-4 border-b border-[var(--border)]">
          <div className="flex items-center gap-2 text-[11px] text-[var(--text-faint)] font-mono mb-1">
            <span className="text-[var(--fork)]">⑂</span>
            <span>fork</span>
            <span>/</span>
            <span>{checkpointShort}…</span>
          </div>
          <h3 id="fork-title" className="text-[15px] font-semibold text-[var(--text-primary)]">
            Fork from step {stepNum}
          </h3>
          <p className="text-[12px] text-[var(--text-muted)] mt-1 leading-relaxed">
            Create a new execution branch from this checkpoint — like{" "}
            <code className="text-[11px] font-mono text-[var(--text-secondary)]">git checkout -b</code>{" "}
            from a commit. Downstream steps replay from your edits.
          </p>
        </div>

        <div className="px-5 pt-3 flex gap-1 border-b border-[var(--border)]">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`tab mb-2 ${tab === t.id ? "tab--active" : ""}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-5 space-y-4 max-h-[50vh] overflow-y-auto">
          {tab === "branch" && (
            <>
              <div>
                <label className="text-[11px] font-medium text-[var(--text-faint)]">
                  Branch name
                </label>
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="experiment/tokyo-rerun"
                  className="input mt-1.5 font-mono text-[12px]"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-[var(--text-faint)]">
                  Instruction for downstream replay
                </label>
                <textarea
                  value={instruction}
                  onChange={(e) => setInstruction(e.target.value)}
                  rows={4}
                  placeholder="Continue planning with budget $500 and destination Tokyo…"
                  className="input mt-1.5 resize-none font-mono text-[12px]"
                />
              </div>
            </>
          )}

          {tab === "state" && (
            <div>
              <label className="text-[11px] font-medium text-[var(--text-faint)]">
                Edit checkpoint state (JSON)
              </label>
              <textarea
                value={stateJson}
                onChange={(e) => setStateJson(e.target.value)}
                rows={12}
                spellCheck={false}
                className="input mt-1.5 resize-none font-mono text-[11px] leading-relaxed"
              />
              <p className="text-[11px] text-[var(--text-faint)] mt-2">
                State edits apply when the graph is resumed with run enabled.
              </p>
            </div>
          )}

          {tab === "prompt" && (
            <div>
              <label className="text-[11px] font-medium text-[var(--text-faint)]">
                Override system / user prompt
              </label>
              <textarea
                value={promptOverride}
                onChange={(e) => setPromptOverride(e.target.value)}
                rows={8}
                placeholder="You are a travel planner. The user wants…"
                className="input mt-1.5 resize-none font-mono text-[12px]"
              />
            </div>
          )}

          {tab === "tool" && (
            <div>
              <label className="text-[11px] font-medium text-[var(--text-faint)]">
                Override tool result
              </label>
              <textarea
                value={toolOverride}
                onChange={(e) => setToolOverride(e.target.value)}
                rows={8}
                placeholder='{"flights": [], "hotels": [...]}'
                className="input mt-1.5 resize-none font-mono text-[12px]"
              />
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-[var(--border)] flex justify-between items-center gap-3">
          <p className="text-[11px] text-[var(--text-faint)]">
            Parent run unchanged
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} disabled={busy} className="btn-ghost">
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSubmit(false)}
              className="btn-ghost border border-[var(--border)]"
            >
              Create branch
            </button>
            {runEnabled && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSubmit(true)}
                className="btn-primary"
              >
                {busy ? "Forking…" : "Fork & replay"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
