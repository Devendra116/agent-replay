interface Props {
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (opts: {
    instruction: string;
    displayName: string;
    run: boolean;
  }) => void;
}

export default function ForkModal({ open, busy, onClose, onSubmit }: Props) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border border-zinc-700 bg-zinc-900 shadow-xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-sm font-semibold text-zinc-100 mb-1">Fork with instruction</h3>
        <p className="text-xs text-zinc-500 mb-4">
          Creates a new branch from this step. Add a message to steer the agent, then run.
        </p>

        <label className="block text-[10px] uppercase tracking-wide text-zinc-500 mb-1">
          Display name (optional)
        </label>
        <input
          id="fork-display-name"
          placeholder="e.g. Retry — Tokyo only"
          className="w-full mb-3 text-sm bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-zinc-100"
        />

        <label className="block text-[10px] uppercase tracking-wide text-zinc-500 mb-1">
          Instruction for agent
        </label>
        <textarea
          id="fork-instruction"
          rows={3}
          placeholder="e.g. Only check Tokyo weather, skip London."
          className="w-full mb-4 text-sm bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-zinc-100 resize-none"
        />

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-3 py-1.5 text-xs rounded-lg text-zinc-400 hover:bg-zinc-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              const instruction =
                (document.getElementById("fork-instruction") as HTMLTextAreaElement)?.value ?? "";
              const displayName =
                (document.getElementById("fork-display-name") as HTMLInputElement)?.value ?? "";
              onSubmit({ instruction, displayName, run: true });
            }}
            className="px-3 py-1.5 text-xs rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
          >
            {busy ? "Working…" : "Fork & Run"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              const displayName =
                (document.getElementById("fork-display-name") as HTMLInputElement)?.value ?? "";
              onSubmit({ instruction: "", displayName, run: false });
            }}
            className="px-3 py-1.5 text-xs rounded-lg bg-amber-600 hover:bg-amber-500 text-white disabled:opacity-50"
          >
            Fork only
          </button>
        </div>
      </div>
    </div>
  );
}
