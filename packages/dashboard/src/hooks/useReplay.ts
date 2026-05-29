import { useCallback, useEffect, useState } from "react";
import { api, type ThreadSummary, type Step, type StepState, type DiffResult, type Fork, type Capabilities } from "../api/client";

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
    setSteps([]);
    setLoading(true);
    api.listSteps(threadId).then(setSteps).finally(() => setLoading(false));
  }, [threadId]);

  return { steps, loading, refresh };
}

export function useStepState(threadId: string | null, checkpointId: string | null) {
  const [state, setState] = useState<StepState | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!threadId || !checkpointId) { setState(null); return; }
    setLoading(true);
    api.getState(threadId, checkpointId).then(setState).finally(() => setLoading(false));
  }, [threadId, checkpointId]);

  return { state, loading };
}

export function useDiff(threadId: string | null, a: string | null, b: string | null) {
  const [diff, setDiff] = useState<DiffResult | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!threadId || !a || !b || a === b) { setDiff(null); return; }
    setLoading(true);
    api.getDiff(threadId, a, b).then(setDiff).finally(() => setLoading(false));
  }, [threadId, a, b]);

  return { diff, loading };
}

export function useForks(threadId: string | null) {
  const [forks, setForks] = useState<Fork[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(() => {
    if (!threadId) { setForks([]); return; }
    setLoading(true);
    api.listForks(threadId).then(setForks).finally(() => setLoading(false));
  }, [threadId]);

  useEffect(() => { refresh(); }, [refresh]);
  return { forks, loading, refresh };
}

export function useCapabilities() {
  const [capabilities, setCapabilities] = useState<Capabilities>({ run_enabled: false });

  useEffect(() => {
    api.getCapabilities().then(setCapabilities).catch(() => {});
  }, []);

  return capabilities;
}

export function useAllForks() {
  const [forks, setForks] = useState<Fork[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(() => {
    setLoading(true);
    api.listAllForks().then(setForks).finally(() => setLoading(false));
  }, []);

  useEffect(() => { refresh(); }, [refresh]);
  return { forks, loading, refresh };
}
