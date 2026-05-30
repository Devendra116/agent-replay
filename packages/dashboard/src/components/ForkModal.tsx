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
  }) => void;
}

const COMING_SOON_TABS: ForkTab[] = ["state", "prompt", "tool"];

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

  useEffect(() => {
    if (!open) return;
    setInstruction(initialInstruction);
    setDisplayName("");
    setTab("branch");
  }, [open, initialInstruction, state]);

  if (!open || !step) return null;

  const stepNum = displayStepNumber(step, stepIndex, isChildThread);
  const checkpointShort = step.checkpoint_id.slice(0, 12);

  const tabs: { id: ForkTab; label: string; soon?: boolean }[] = [
    { id: "branch", label: "Branch" },
    { id: "state", label: "State", soon: true },
    { id: "prompt", label: "Prompt", soon: true },
    { id: "tool", label: "Tool result", soon: true },
  ];

  const handleSubmit = (run: boolean) => {
    if (tab !== "branch") return;
    onSubmit({
      instruction: instruction.trim(),
      displayName: displayName.trim(),
      run: run && runEnabled,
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
            Create a new branch from this checkpoint. Use{" "}
            <strong className="font-medium text-[var(--text-secondary)]">Fork & replay</strong> to
            continue execution from here with your current code.
          </p>
        </div>

        <div className="px-5 pt-3 flex gap-1 border-b border-[var(--border)]">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              disabled={t.soon}
              onClick={() => !t.soon && setTab(t.id)}
              title={t.soon ? "Coming soon" : undefined}
              className={`tab mb-2 flex items-center gap-1 ${
                tab === t.id ? "tab--active" : ""
              } ${t.soon ? "opacity-40 cursor-not-allowed" : ""}`}
            >
              {t.label}
              {t.soon && (
                <span className="text-[9px] uppercase tracking-wide text-[var(--text-faint)]">
                  soon
                </span>
              )}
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
                  New user message (optional)
                </label>
                <textarea
                  value={instruction}
                  onChange={(e) => setInstruction(e.target.value)}
                  rows={4}
                  placeholder="Continue planning with budget $500 and destination Tokyo…"
                  className="input mt-1.5 resize-none font-mono text-[12px]"
                />
                <p className="text-[11px] text-[var(--text-faint)] mt-2 leading-relaxed">
                  Appends a user message when you choose Fork & replay. Does not change the system
                  prompt — that requires prompt override (coming soon).
                </p>
              </div>
            </>
          )}

          {COMING_SOON_TABS.includes(tab) && (
            <div className="rounded-md border border-dashed border-[var(--border)] bg-[var(--bg-code)] px-4 py-8 text-center">
              <p className="text-[13px] font-medium text-[var(--text-secondary)]">Coming soon</p>
              <p className="text-[11px] text-[var(--text-faint)] mt-2 max-w-xs mx-auto leading-relaxed">
                {tab === "state" &&
                  "Edit checkpoint state before resuming — inject custom memory, fix bad values."}
                {tab === "prompt" &&
                  "Override the system or user prompt at this step without changing your agent code."}
                {tab === "tool" &&
                  "Inject a fake tool result to simulate API responses or test error paths."}
              </p>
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
              disabled={busy || tab !== "branch"}
              onClick={() => handleSubmit(false)}
              className="btn-ghost border border-[var(--border)]"
            >
              Create branch
            </button>
            {runEnabled && (
              <button
                type="button"
                disabled={busy || tab !== "branch"}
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
