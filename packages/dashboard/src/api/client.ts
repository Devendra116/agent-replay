const BASE = "/api";

export type ThreadType = "workflow" | "branch" | "execution";

export interface ThreadSummary {
  thread_id: string;
  parent_id: string | null;
  thread_type: ThreadType;
  display_name: string | null;
  source_checkpoint_id: string | null;
  checkpoint_count: number;
  latest_checkpoint_id: string | null;
  latest_step: number | null;
  latest_source: string | null;
  created_at: string;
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

export interface Capabilities {
  run_enabled: boolean;
}

export interface ForkResponse {
  config: { configurable: { thread_id: string; checkpoint_ns: string; checkpoint_id: string } };
  thread_id: string;
  display_name?: string | null;
  run?: ForkRunResult;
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

export interface RunResponse {
  thread_id: string;
  source_thread_id?: string;
  execution_id?: string;
  status: string;
  message?: string;
  checkpoints_before?: number;
  checkpoints_after?: number;
  result?: Record<string, unknown>;
}

export interface Execution {
  thread_id: string;
  parent_id: string | null;
  display_name: string | null;
  source_checkpoint_id: string | null;
  created_at: string;
  execution_id: string | null;
  status: string;
  input_summary: string | null;
  error_message: string | null;
  checkpoints_before: number | null;
  checkpoints_after: number | null;
  started_at: string | null;
  completed_at: string | null;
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

export interface RestartResponse {
  thread_id: string;
  source_thread_id: string;
  source_step: number;
  source_checkpoint_id: string;
  execution_id: string;
  status: string;
  steps_executed: number;
  error: string | null;
}

export interface StepComparison {
  step_index: number;
  node_name: string | null;
  matched: boolean;
  differences: string[];
}

export interface ReplayReport {
  thread_id: string;
  replay_thread_id: string | null;
  mode: string;
  passed: boolean;
  summary: string;
  total_steps: number;
  matched_steps: number;
  diverged_steps: number;
  error: string | null;
  steps: StepComparison[];
}

export interface StepInfo {
  index: number;
  checkpoint_id: string;
  node_name: string;
  step: number | null;
}

export const api = {
  listThreads: (threadType?: ThreadType) =>
    get<ThreadSummary[]>(threadType ? `/threads?thread_type=${threadType}` : "/threads"),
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
  listBranches: (threadId: string) =>
    get<ThreadSummary[]>(`/threads/${threadId}/branches`),
  listExecutions: (threadId: string) =>
    get<Execution[]>(`/threads/${threadId}/executions`),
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
  restartThread: (
    threadId: string,
    opts: {
      from_step?: number;
      from_checkpoint?: string;
      from_last?: boolean;
      instruction?: string;
      display_name?: string;
    },
  ) => post<RestartResponse>(`/threads/${threadId}/restart`, opts),
  replayThread: (threadId: string, mode: "deterministic" | "regression") =>
    post<ReplayReport>(`/threads/${threadId}/replay`, { mode }),
  listStepsForRestart: (threadId: string) =>
    get<StepInfo[]>(`/threads/${threadId}/steps-list`),
};
