import type { ForkRunResult, RunResponse } from "../api/client";

export function formatRunStatus(
  res: RunResponse | ForkRunResult,
  fallbackBefore?: number,
  fallbackAfter?: number,
): string {
  if (res.message && res.status === "no_op") return res.message;

  const before = res.checkpoints_before ?? fallbackBefore;
  const after = res.checkpoints_after ?? fallbackAfter;

  if (typeof before === "number" && typeof after === "number") {
    const added = Math.max(0, after - before);
    if (res.status === "no_op") {
      return `No new steps (${before} total). Add an instruction or pick an earlier step.`;
    }
    return `Recorded ${added} new step(s) in branch ${(res as RunResponse).thread_id?.slice(0, 8) ?? ""}`;
  }

  if (res.status === "completed") return "Run completed — new branch created.";
  return res.message || "Done.";
}
