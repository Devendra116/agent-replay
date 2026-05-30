interface Props {
  onSelectLastStep?: () => void;
  hasSteps: boolean;
}

export default function InspectorEmpty({ onSelectLastStep, hasSteps }: Props) {
  return (
    <div className="flex flex-col items-center justify-center h-full p-8 text-center">
      <p className="text-[15px] font-medium text-[var(--text-primary)] mb-2">No step selected</p>
      <p className="text-[14px] text-[var(--text-muted)] max-w-xs leading-relaxed">
        Click a node on the graph or a chip on the timeline to inspect state, diff, and branches.
      </p>
      {hasSteps && onSelectLastStep && (
        <button type="button" onClick={onSelectLastStep} className="btn-ghost mt-4 text-[14px]">
          Jump to latest step
        </button>
      )}
    </div>
  );
}
