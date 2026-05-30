import { useState } from "react";

interface Props {
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (instruction: string) => void;
}

export default function RunModal({ open, busy, onClose, onSubmit }: Props) {
  const [instruction, setInstruction] = useState("");

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-labelledby="run-title"
      >
        <div className="px-5 py-4 border-b border-[var(--border)]">
          <h3 id="run-title" className="text-[14px] font-semibold text-[var(--text-primary)]">
            Continue with instruction
          </h3>
          <p className="text-[12px] text-[var(--text-muted)] mt-1">
            Required when the agent has already finished at this step.
          </p>
        </div>
        <div className="p-5">
          <textarea
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            rows={3}
            autoFocus
            placeholder="e.g. Try again, only use Tokyo"
            className="input resize-none"
          />
        </div>
        <div className="px-5 py-4 border-t border-[var(--border)] flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="btn-ghost">
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || !instruction.trim()}
            onClick={() => onSubmit(instruction.trim())}
            className="btn-primary"
          >
            {busy ? "Running…" : "Run"}
          </button>
        </div>
      </div>
    </div>
  );
}
