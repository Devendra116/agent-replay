const BASE = "/api";

export interface ThreadSummary {
  thread_id: string;
  display_name: string | null;
  is_fork: boolean;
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
  source_display_name?: string | null;
  target_display_name?: string | null;
}

export interface ForkResponse {
  config: { configurable: { thread_id: string; checkpoint_ns: string; checkpoint_id: string } };
  thread_id: string;
  display_name?: string | null;
  run?: ForkRunResult;
}

export interface Capabilities {
  run_enabled: boolean;
}

export interface RunResponse {
  thread_id: string;
  source_thread_id?: string;
  status: string;
  message?: string;
  checkpoints_before?: number;
  checkpoints_after?: number;
  result?: Record<string, unknown>;
}

export interface ForkRunResult {
  status: string;
  message?: string;
  checkpoints_before?: number;
  checkpoints_after?: number;
  result?: Record<string, unknown>;
}

export interface ForkOptions {
  checkpointId: string;
  newThreadId?: string;
  displayName?: string;
  instruction?: string;
  run?: boolean;
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GET ${path}: ${res.status} ${text}`);
  }
  return res.json();
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`POST ${path}: ${res.status} ${text}`);
  }
  return res.json();
}

async function patch<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`PATCH ${path}: ${res.status} ${text}`);
  }
  return res.json();
}

export const api = {
  listThreads: () => get<ThreadSummary[]>("/threads"),
  listAllForks: () => get<Fork[]>("/forks"),
  listSteps: (threadId: string) => get<Step[]>(`/threads/${threadId}/steps`),
  getState: (threadId: string, checkpointId: string) =>
    get<StepState>(`/threads/${threadId}/steps/${checkpointId}/state`),
  getDiff: (threadId: string, a: string, b: string) =>
    get<DiffResult>(`/threads/${threadId}/diff/${a}/${b}`),
  createFork: (threadId: string, opts: ForkOptions) =>
    post<ForkResponse>(`/threads/${threadId}/fork`, {
      checkpoint_id: opts.checkpointId,
      new_thread_id: opts.newThreadId,
      display_name: opts.displayName || undefined,
      instruction: opts.instruction || undefined,
      run: opts.run ?? false,
    }),
  listForks: (threadId: string) => get<Fork[]>(`/threads/${threadId}/forks`),
  renameThread: (threadId: string, displayName: string) =>
    patch<{ thread_id: string; display_name: string }>(`/threads/${threadId}/label`, {
      display_name: displayName,
    }),
  getCapabilities: () => get<Capabilities>("/capabilities"),
  runThread: (threadId: string, opts?: { input?: Record<string, unknown>; instruction?: string }) =>
    post<RunResponse>(`/threads/${threadId}/run`, {
      input: opts?.input,
      instruction: opts?.instruction,
    }),
};
