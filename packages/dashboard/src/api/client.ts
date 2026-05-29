const BASE = "/api";

export interface ThreadSummary {
  thread_id: string;
  checkpoint_count: number;
  latest_checkpoint_id: string | null;
  latest_step: number | null;
  latest_source: string | null;
}

export interface Step {
  checkpoint_id: string;
  parent_checkpoint_id: string | null;
  step: number | null;
  source: string | null;
  wall_clock_ms: number | null;
  node_name: string | null;
  step_index: number | null;
}

export interface StepState {
  checkpoint_id: string;
  channel_values: Record<string, unknown>;
  metadata: Record<string, unknown>;
}

export interface DiffResult {
  added: Record<string, unknown>;
  removed: Record<string, unknown>;
  changed: Record<string, unknown>;
  unchanged: string[];
}

export interface Fork {
  fork_id: string;
  source_thread_id: string;
  source_checkpoint_id: string;
  target_thread_id: string;
  created_at: string;
}

export interface ForkResponse {
  config: { configurable: { thread_id: string; checkpoint_ns: string; checkpoint_id: string } };
}

export interface Capabilities {
  run_enabled: boolean;
}

export interface RunResponse {
  thread_id: string;
  status: string;
  result: Record<string, unknown>;
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`GET ${path}: ${res.status}`);
  return res.json();
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`POST ${path}: ${res.status}`);
  return res.json();
}

export const api = {
  listThreads: () => get<ThreadSummary[]>("/threads"),
  listSteps: (threadId: string) => get<Step[]>(`/threads/${threadId}/steps`),
  getState: (threadId: string, checkpointId: string) =>
    get<StepState>(`/threads/${threadId}/steps/${checkpointId}/state`),
  getDiff: (threadId: string, a: string, b: string) =>
    get<DiffResult>(`/threads/${threadId}/diff/${a}/${b}`),
  createFork: (threadId: string, checkpointId: string, newThreadId?: string) =>
    post<ForkResponse>(`/threads/${threadId}/fork`, {
      checkpoint_id: checkpointId,
      new_thread_id: newThreadId || undefined,
    }),
  listForks: (threadId: string) => get<Fork[]>(`/threads/${threadId}/forks`),
  getCapabilities: () => get<Capabilities>("/capabilities"),
  runThread: (threadId: string, input?: Record<string, unknown>) =>
    post<RunResponse>(`/threads/${threadId}/run`, input ? { input } : {}),
};
