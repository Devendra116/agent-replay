import { useCallback, useEffect, useState } from "react";
import { api, type ThreadSummary, type Step, type StepState, type DiffResult, type Capabilities, type Execution } from "../api/client";

export function useThreads() {
  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(() => {
    setLoading(true);
    api.listThreads().then(setThreads).finally(() => setLoading(false));
  }, []);

  useEffect(() => { refresh(); }, [refresh]);
  return { threads, loading, refresh };
}

export function useSteps(threadId: string | null) {
  const [steps, setSteps] = useState<Step[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(() => {
    if (!threadId) { setSteps([]); return; }
    setLoading(true);
    api.listSteps(threadId).then(setSteps).finally(() => setLoading(false));
  }, [threadId]);

  useEffect(() => {
    if (!threadId) {
      setSteps([]);
      return;
    }
    let stale = false;
    setSteps([]);
    setLoading(true);
    api.listSteps(threadId)
      .then((data) => { if (!stale) setSteps(data); })
      .catch(() => { if (!stale) setSteps([]); })
      .finally(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
  }, [threadId]);

  return { steps, loading, refresh };
}

export function useStepState(threadId: string | null, checkpointId: string | null) {
  const [state, setState] = useState<StepState | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!threadId || !checkpointId) { setState(null); return; }
    let stale = false;
    setLoading(true);
    api.getState(threadId, checkpointId)
      .then((data) => { if (!stale) setState(data); })
      .catch(() => { if (!stale) setState(null); })
      .finally(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
  }, [threadId, checkpointId]);

  return { state, loading };
}

export function useDiff(threadId: string | null, a: string | null, b: string | null) {
  const [diff, setDiff] = useState<DiffResult | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!threadId || !a || !b || a === b) { setDiff(null); return; }
    let stale = false;
    setLoading(true);
    api.getDiff(threadId, a, b)
      .then((data) => { if (!stale) setDiff(data); })
      .catch(() => { if (!stale) setDiff(null); })
      .finally(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
  }, [threadId, a, b]);

  return { diff, loading };
}

export function useExecutions(threadId: string | null) {
  const [executions, setExecutions] = useState<Execution[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(() => {
    if (!threadId) { setExecutions([]); return; }
    setLoading(true);
    api.listExecutions(threadId).then(setExecutions).finally(() => setLoading(false));
  }, [threadId]);

  useEffect(() => { refresh(); }, [refresh]);
  return { executions, loading, refresh };
}

export function useCapabilities() {
  const [capabilities, setCapabilities] = useState<Capabilities>({ run_enabled: false });

  useEffect(() => {
    api.getCapabilities().then(setCapabilities).catch(() => {});
  }, []);

  return capabilities;
}
