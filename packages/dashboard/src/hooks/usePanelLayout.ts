import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "langgraph-replay:panel-layout-v2";

export type ViewMode = "graph" | "split" | "inspector";

interface PanelLayout {
  viewMode: ViewMode;
  timelineOpen: boolean;
  inspectorWidth: number;
  timelineHeight: number;
}

const DEFAULT: PanelLayout = {
  viewMode: "graph",
  timelineOpen: true,
  inspectorWidth: 420,
  timelineHeight: 156,
};

function load(): PanelLayout {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT;
    const parsed = JSON.parse(raw) as Partial<PanelLayout> & {
      graphOpen?: boolean;
      inspectorOpen?: boolean;
    };
    if (parsed.viewMode) {
      return { ...DEFAULT, ...parsed };
    }
    if (parsed.graphOpen === true && parsed.inspectorOpen === false) {
      return { ...DEFAULT, ...parsed, viewMode: "graph" };
    }
    if (parsed.graphOpen === false && parsed.inspectorOpen === true) {
      return { ...DEFAULT, ...parsed, viewMode: "inspector" };
    }
    return { ...DEFAULT, ...parsed, viewMode: "split" };
  } catch {
    return DEFAULT;
  }
}

function save(layout: PanelLayout) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
  } catch {
    /* ignore */
  }
}

export function usePanelLayout() {
  const [layout, setLayout] = useState<PanelLayout>(load);

  useEffect(() => {
    save(layout);
  }, [layout]);

  const setViewMode = useCallback((viewMode: ViewMode) => {
    setLayout((l) => ({ ...l, viewMode }));
  }, []);

  const setTimelineOpen = useCallback((timelineOpen: boolean) => {
    setLayout((l) => ({ ...l, timelineOpen }));
  }, []);

  const setInspectorWidth = useCallback((inspectorWidth: number) => {
    setLayout((l) => ({
      ...l,
      inspectorWidth: Math.min(640, Math.max(320, inspectorWidth)),
    }));
  }, []);

  const setTimelineHeight = useCallback((timelineHeight: number) => {
    setLayout((l) => ({
      ...l,
      timelineHeight: Math.min(320, Math.max(100, timelineHeight)),
    }));
  }, []);

  const graphOpen = layout.viewMode === "graph" || layout.viewMode === "split";
  const inspectorOpen = layout.viewMode === "inspector" || layout.viewMode === "split";

  return {
    ...layout,
    graphOpen,
    inspectorOpen,
    setViewMode,
    setTimelineOpen,
    setInspectorWidth,
    setTimelineHeight,
  };
}
