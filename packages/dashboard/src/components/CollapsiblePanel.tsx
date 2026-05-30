import { useCallback, useRef, type ReactNode } from "react";

type Edge = "right" | "bottom";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  edge: Edge;
  size: number;
  onResize: (size: number) => void;
  minSize?: number;
  maxSize?: number;
  collapsedLabel: string;
  children: ReactNode;
}

export default function CollapsiblePanel({
  open,
  onOpenChange,
  edge,
  size,
  onResize,
  minSize = edge === "right" ? 280 : 72,
  maxSize = edge === "right" ? 520 : 280,
  collapsedLabel,
  children,
}: Props) {
  const dragging = useRef(false);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      dragging.current = true;
      const start = edge === "right" ? e.clientX : e.clientY;
      const startSize = size;

      const onMove = (ev: PointerEvent) => {
        if (!dragging.current) return;
        const delta = edge === "right" ? start - ev.clientX : start - ev.clientY;
        onResize(startSize + delta);
      };

      const onUp = () => {
        dragging.current = false;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [edge, onResize, size],
  );

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => onOpenChange(true)}
        className={`shrink-0 flex items-center justify-center bg-[var(--bg-elevated)] border-[var(--border)] hover:bg-[var(--bg-hover)] transition-colors ${
          edge === "right"
            ? "w-9 border-l"
            : "h-9 w-full border-t"
        }`}
        title={`Show ${collapsedLabel}`}
        aria-label={`Show ${collapsedLabel}`}
      >
        <span
          className={`text-[11px] font-medium text-[var(--text-muted)] px-1 ${
            edge === "right" ? "[writing-mode:vertical-rl] rotate-180" : ""
          }`}
        >
          {collapsedLabel}
        </span>
      </button>
    );
  }

  const sizeStyle =
    edge === "right"
      ? { width: size, minWidth: minSize, maxWidth: maxSize }
      : { height: size, minHeight: minSize, maxHeight: maxSize };

  if (edge === "right") {
    return (
      <div className="shrink-0 flex flex-row min-h-0" style={sizeStyle}>
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={`Resize ${collapsedLabel}`}
          onPointerDown={onPointerDown}
          className="w-1 shrink-0 cursor-col-resize hover:bg-[var(--border-strong)] active:bg-[var(--text-faint)]"
        />
        <div className="flex-1 flex flex-col min-h-0 min-w-0 border-l border-[var(--border)] bg-[var(--bg-elevated)]">
          <PanelChrome label={collapsedLabel} onClose={() => onOpenChange(false)} />
          <div className="flex-1 min-h-0 overflow-hidden flex flex-col">{children}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="shrink-0 flex flex-col min-w-0 border-t border-[var(--border)] bg-[var(--bg-elevated)]" style={sizeStyle}>
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label={`Resize ${collapsedLabel}`}
        onPointerDown={onPointerDown}
        className="h-1 shrink-0 cursor-row-resize hover:bg-[var(--border-strong)] active:bg-[var(--text-faint)]"
      />
      <PanelChrome label={collapsedLabel} onClose={() => onOpenChange(false)} />
      <div className="flex-1 min-h-0 overflow-hidden flex flex-col">{children}</div>
    </div>
  );
}

function PanelChrome({ label, onClose }: { label: string; onClose: () => void }) {
  return (
    <div className="shrink-0 flex items-center justify-between px-2 h-7 border-b border-[var(--border)]">
      <span className="text-[10px] font-medium text-[var(--text-faint)] uppercase tracking-wider px-1">
        {label}
      </span>
      <button
        type="button"
        onClick={onClose}
        className="p-0.5 rounded text-[var(--text-faint)] hover:text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
        title={`Hide ${label}`}
        aria-label={`Hide ${label}`}
      >
        <span className="text-[13px] leading-none">×</span>
      </button>
    </div>
  );
}
