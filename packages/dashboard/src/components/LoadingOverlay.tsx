interface Props {
  show: boolean;
  label?: string;
}

export default function LoadingOverlay({ show, label = "Working…" }: Props) {
  if (!show) return null;
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50">
      <div className="flex items-center gap-3 px-4 py-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)]">
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--text-primary)] animate-pulse" />
        <p className="text-[13px] text-[var(--text-secondary)]">{label}</p>
      </div>
    </div>
  );
}
