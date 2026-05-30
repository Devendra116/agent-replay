import { useCallback, useEffect, useMemo } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  type Node,
  type Edge,
  type NodeMouseHandler,
  BackgroundVariant,
} from "@xyflow/react";
import type { Step } from "../api/client";
import ExecutionNode from "./graph/ExecutionNode";
import { classifyStep, displayStepNumber, stepDurationMs } from "../utils/stepKind";

const nodeTypes = { execution: ExecutionNode } as const;

const NODE_W = 188;
const NODE_H = 64;
const GAP_X = 80;
const GAP_Y = 96;

interface Props {
  steps: Step[];
  selectedId: string | null;
  forkCountsByCheckpoint: Map<string, number>;
  isChildThread?: boolean;
  onSelect: (checkpointId: string) => void;
}

function buildLayout(
  steps: Step[],
  selectedId: string | null,
  forkCounts: Map<string, number>,
  isChildThread: boolean,
  onSelectStep: (checkpointId: string) => void,
): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = [];
  const edges: Edge[] = [];

  let row = 0;
  let col = 0;
  const colsPerRow = 5;

  steps.forEach((step, index) => {
    const meta = classifyStep(step, index, steps.length);
    const prev = index > 0 ? steps[index - 1] : null;
    const duration = stepDurationMs(step, prev);
    const forks = forkCounts.get(step.checkpoint_id) ?? 0;

    const x = col * (NODE_W + GAP_X);
    const y = row * (NODE_H + GAP_Y);

    nodes.push({
      id: step.checkpoint_id,
      type: "execution",
      position: { x, y },
      data: {
        label: meta.label,
        kind: meta.kind,
        durationMs: duration,
        stepNumber: displayStepNumber(step, index, isChildThread),
        selected: step.checkpoint_id === selectedId,
        forkCount: forks,
        failed: false,
        onSelect: () => onSelectStep(step.checkpoint_id),
      },
      draggable: false,
      selectable: true,
    });

    if (index > 0) {
      const parent = steps[index - 1];
      edges.push({
        id: `${parent.checkpoint_id}->${step.checkpoint_id}`,
        source: parent.checkpoint_id,
        target: step.checkpoint_id,
        type: "smoothstep",
        animated: step.checkpoint_id === selectedId,
      });
    }

    col += 1;
    if (col >= colsPerRow) {
      col = 0;
      row += 1;
    }
  });

  return { nodes, edges };
}

export default function ExecutionGraph({
  steps,
  selectedId,
  forkCountsByCheckpoint,
  isChildThread = false,
  onSelect,
}: Props) {
  const layout = useMemo(
    () => buildLayout(steps, selectedId, forkCountsByCheckpoint, isChildThread, onSelect),
    [steps, selectedId, forkCountsByCheckpoint, isChildThread, onSelect],
  );

  const [nodes, setNodes, onNodesChange] = useNodesState(layout.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(layout.edges);

  useEffect(() => {
    setNodes(layout.nodes);
    setEdges(layout.edges);
  }, [layout, setNodes, setEdges]);

  const onNodeClick: NodeMouseHandler = useCallback(
    (_, node) => {
      onSelect(node.id);
    },
    [onSelect],
  );

  if (!steps.length) {
    return (
      <div className="flex-1 flex items-center justify-center text-[13px] text-[var(--text-muted)]">
        No execution steps recorded
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 w-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={onNodeClick}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.35, maxZoom: 1.2 }}
        minZoom={0.25}
        maxZoom={1.5}
        proOptions={{ hideAttribution: true }}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable
        selectNodesOnDrag={false}
        panOnScroll
        zoomOnScroll
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="rgba(255,255,255,0.04)" />
        <Controls showInteractive={false} position="bottom-left" />
        <MiniMap
          nodeColor={() => "#27272a"}
          maskColor="rgba(9,9,11,0.85)"
          className="!bg-[var(--bg-elevated)] !border !border-[var(--border)] !rounded-lg"
          pannable
          zoomable
        />
      </ReactFlow>
    </div>
  );
}
