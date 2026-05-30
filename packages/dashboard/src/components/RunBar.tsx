import { useState } from "react";

interface Props {
  runEnabled: boolean;
  busy: boolean;
  needsInstruction: boolean;
  canFork: boolean;
  forkStepLabel?: string;
  onRun: (instruction: string) => void;
  onFork: (instruction: string) => void;
}

export default function RunBar({
  runEnabled,
  busy,
  needsInstruction,
  canFork,
  forkStepLabel,
  onRun,
  onFork,
}: Props) {
  const [input, setInput] = useState("");

  const submitRun = () => {
    const instruction = input.trim();
    if (needsInstruction && !instruction) return;
    onRun(instruction);
  };

  return (
    <div className="flex items-stretch gap-2 min-w-0 flex-1 max-w-3xl">
      <input
        type="text"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            submitRun();
          }
        }}
        placeholder={
          needsInstruction
            ? "Instruction required to continue this branch…"
            : "Additional input for run or fork (optional)"
        }
        disabled={busy}
        className="input flex-1 min-w-0 text-[14px] py-2"
      />
      <button
        type="button"
        onClick={() => onFork(input.trim())}
        disabled={busy || !canFork}
        className={
          canFork
            ? "btn-fork shrink-0 px-4 text-[14px]"
            : "btn-ghost shrink-0 px-4 text-[14px] border border-[var(--border)]"
        }
        title={
          canFork
            ? forkStepLabel
              ? `Fork from ${forkStepLabel}`
              : "Fork from selected step"
            : "Select a step on the graph or timeline to fork"
        }
      >
        {busy ? "…" : "⑂ Fork"}
      </button>
      <button
        type="button"
        onClick={submitRun}
        disabled={busy || !runEnabled || (needsInstruction && !input.trim())}
        className="btn-primary shrink-0 px-5 text-[14px]"
        title={
          runEnabled
            ? "Resume agent from latest checkpoint"
            : "Start server with --graph module:build_graph to enable run"
        }
      >
        {busy ? "Working…" : "▶ Run"}
      </button>
    </div>
  );
}
