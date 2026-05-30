import type { Step } from "../api/client";

export type StepKind =
  | "start"
  | "llm"
  | "tool"
  | "memory"
  | "human"
  | "retry"
  | "fork"
  | "branch"
  | "complete";

export interface StepKindMeta {
  kind: StepKind;
  label: string;
  shortLabel: string;
}

/** 1-based step label shown in graph, timeline, and inspector. */
export function displayStepNumber(
  step: Step,
  index: number,
  isChildThread = false,
): number {
  if (isChildThread || step.source === "fork") {
    return index + 1;
  }
  if (step.source === "input" || step.step === -1) {
    return index + 1;
  }
  if (typeof step.step === "number" && step.step >= 0) {
    return step.step + 1;
  }
  return index + 1;
}

export function classifyStep(step: Step, index: number, total: number): StepKindMeta {
  if (index === 0 || step.source === "input") {
    return { kind: "start", label: "Start", shortLabel: "Start" };
  }
  if (step.source === "fork") {
    return { kind: "fork", label: step.node_name ?? "Fork", shortLabel: "Fork" };
  }

  const node = (step.node_name ?? "").toLowerCase();

  if (node.includes("tool") || node === "tools") {
    return { kind: "tool", label: step.node_name ?? "Tool call", shortLabel: "Tool" };
  }
  if (node.includes("memory") || node.includes("store")) {
    return { kind: "memory", label: step.node_name ?? "Memory", shortLabel: "Memory" };
  }
  if (node.includes("human") || node.includes("approval")) {
    return { kind: "human", label: step.node_name ?? "Human", shortLabel: "Human" };
  }
  if (node.includes("retry")) {
    return { kind: "retry", label: step.node_name ?? "Retry", shortLabel: "Retry" };
  }

  if (index === total - 1) {
    return {
      kind: "complete",
      label: step.node_name ?? "Complete",
      shortLabel: "Done",
    };
  }

  if (node.includes("agent") || node.includes("chat") || node.includes("model") || node) {
    return {
      kind: "llm",
      label: step.node_name ?? "LLM",
      shortLabel: "LLM",
    };
  }

  return {
    kind: "llm",
    label: step.node_name ?? `Step ${displayStepNumber(step, index)}`,
    shortLabel: "Step",
  };
}

/** Elapsed ms for this checkpoint relative to the previous one in the same thread. */
export function stepDurationMs(step: Step, prev?: Step | null): number | null {
  if (step.wall_clock_ms == null) return null;
  if (prev?.wall_clock_ms == null) {
    return null;
  }
  const delta = step.wall_clock_ms - prev.wall_clock_ms;
  if (delta < 0) return null;
  return delta;
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms == null) return "—";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;
}

export function formatRelativeTime(ms: number | null | undefined): string {
  if (ms == null) return "";
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "";
  const now = Date.now();
  const diff = now - d.getTime();
  if (diff < 60_000) return "just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
