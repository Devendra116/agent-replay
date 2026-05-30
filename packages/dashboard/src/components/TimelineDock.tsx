import { useCallback, useRef, type ReactNode } from "react";

interface Props {
  open: boolean;
  height: number;
  onResize: (height: number) => void;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}

export default function TimelineDock({ open, height, onResize, onOpenChange, children }: Props) {
  const dragging = useRef(false);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      dragging.current = true;
      const startY = e.clientY;
      const startH = height;

      const onMove = (ev: PointerEvent) => {
        if (!dragging.current) return;
        onResize(startH + (startY - ev.clientY));
      };

      const onUp = () => {
        dragging.current = false;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [height, onResize],
  );

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => onOpenChange(true)}
        className="shrink-0 h-10 w-full border-t border-[var(--border)] bg-[var(--bg-elevated)] text-[13px] font-medium text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)] transition-colors"
      >
        Show timeline
      </button>
    );
  }

  return (
    <div
      className="shrink-0 flex flex-col border-t border-[var(--border)] bg-[var(--bg-elevated)]"
      style={{ height }}
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize timeline"
        onPointerDown={onPointerDown}
        className="h-1.5 shrink-0 cursor-row-resize hover:bg-[var(--border-strong)] active:bg-[var(--text-faint)]"
      />
      <div className="shrink-0 flex items-center justify-between px-4 h-9 border-b border-[var(--border)]">
        <span className="text-[12px] font-medium text-[var(--text-secondary)] uppercase tracking-wider">
          Timeline
        </span>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className="p-1 rounded-md text-[var(--text-faint)] hover:text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] text-[14px]"
          title="Hide timeline"
          aria-label="Hide timeline"
        >
          ×
        </button>
      </div>
      <div className="flex-1 min-h-0 overflow-auto">{children}</div>
    </div>
  );
}
