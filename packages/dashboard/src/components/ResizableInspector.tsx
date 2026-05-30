import { useCallback, useRef, type ReactNode } from "react";

interface Props {
  width: number;
  fullWidth: boolean;
  onResize: (width: number) => void;
  onClose: () => void;
  children: ReactNode;
}

export default function ResizableInspector({
  width,
  fullWidth,
  onResize,
  onClose,
  children,
}: Props) {
  const dragging = useRef(false);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (fullWidth) return;
      e.preventDefault();
      dragging.current = true;
      const startX = e.clientX;
      const startW = width;

      const onMove = (ev: PointerEvent) => {
        if (!dragging.current) return;
        onResize(startW + (startX - ev.clientX));
      };

      const onUp = () => {
        dragging.current = false;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [fullWidth, onResize, width],
  );

  return (
    <div
      className={`flex flex-row min-h-0 shrink-0 border-l border-[var(--border)] bg-[var(--bg-elevated)] ${
        fullWidth ? "flex-1 min-w-0" : ""
      }`}
      style={fullWidth ? undefined : { width, minWidth: 320, maxWidth: 640 }}
    >
      {!fullWidth && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize inspector"
          onPointerDown={onPointerDown}
          className="w-1.5 shrink-0 cursor-col-resize hover:bg-[var(--border-strong)] active:bg-[var(--text-faint)]"
        />
      )}
      <div className="flex-1 flex flex-col min-h-0 min-w-0">
        <div className="shrink-0 flex items-center justify-between px-3 h-9 border-b border-[var(--border)]">
          <span className="text-[12px] font-medium text-[var(--text-secondary)] uppercase tracking-wider">
            Inspector
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-[var(--text-faint)] hover:text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            title="Show graph only"
            aria-label="Close inspector"
          >
            <span className="text-[15px] leading-none">×</span>
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">{children}</div>
      </div>
    </div>
  );
}
