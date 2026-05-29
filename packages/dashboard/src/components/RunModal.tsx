interface Props {
  open: boolean;
  busy: boolean;
  title?: string;
  onClose: () => void;
  onSubmit: (instruction: string) => void;
}

export default function RunModal({
  open,
  busy,
  title = "Run with instruction",
  onClose,
  onSubmit,
}: Props) {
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
        <h3 className="text-sm font-semibold text-zinc-100 mb-1">{title}</h3>
        <p className="text-xs text-zinc-500 mb-4">
          The agent already completed at this point. Tell it what to do next — this is required
          to create new steps.
        </p>

        <textarea
          id="run-instruction"
          rows={3}
          autoFocus
          placeholder="e.g. Try again but only check Tokyo weather"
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
                (document.getElementById("run-instruction") as HTMLTextAreaElement)?.value ?? "";
              if (!instruction.trim()) return;
              onSubmit(instruction.trim());
            }}
            className="px-3 py-1.5 text-xs rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50"
          >
            {busy ? "Running…" : "Run"}
          </button>
        </div>
      </div>
    </div>
  );
}
