export type ViewTab = "state" | "diff";

export interface ReplayUrlState {
  thread: string | null;
  step: string | null;
  view: ViewTab;
}

const DEFAULT_VIEW: ViewTab = "state";

export function parseReplayUrl(search = window.location.search): ReplayUrlState {
  const params = new URLSearchParams(search);
  const view = params.get("view");
  return {
    thread: params.get("thread"),
    step: params.get("step"),
    view: view === "diff" ? "diff" : DEFAULT_VIEW,
  };
}

export function buildReplayUrl(state: ReplayUrlState): string {
  const params = new URLSearchParams();
  if (state.thread) params.set("thread", state.thread);
  if (state.step) params.set("step", state.step);
  if (state.view && state.view !== DEFAULT_VIEW) params.set("view", state.view);
  const q = params.toString();
  return `${window.location.pathname}${q ? `?${q}` : ""}`;
}

export function fullReplayUrl(state: ReplayUrlState): string {
  return `${window.location.origin}${buildReplayUrl(state)}`;
}

export function replaceReplayUrl(state: ReplayUrlState): void {
  const next = buildReplayUrl(state);
  if (next !== `${window.location.pathname}${window.location.search}`) {
    window.history.replaceState(state, "", next);
  }
}

export function pushReplayUrl(state: ReplayUrlState): void {
  window.history.pushState(state, "", buildReplayUrl(state));
}
