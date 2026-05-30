import type { StepState } from "../api/client";

export interface IoSlice {
  input: unknown;
  output: unknown;
  prompt: string | null;
  toolCalls: unknown[];
}

export function extractIo(state: StepState | null): IoSlice {
  if (!state) {
    return { input: null, output: null, prompt: null, toolCalls: [] };
  }

  const values = state.channel_values ?? {};
  const messages = Array.isArray(values.messages) ? values.messages : [];

  let prompt: string | null = null;
  const toolCalls: unknown[] = [];

  for (const msg of messages) {
    if (msg && typeof msg === "object") {
      const m = msg as Record<string, unknown>;
      const type = String(m.type ?? m.role ?? "").toLowerCase();
      if (type.includes("human") || type === "user") {
        const content = m.content;
        if (typeof content === "string" && !prompt) prompt = content;
      }
      if (m.tool_calls && Array.isArray(m.tool_calls)) {
        toolCalls.push(...m.tool_calls);
      }
      if (type.includes("tool") && m.name) {
        toolCalls.push({ name: m.name, content: m.content });
      }
    }
  }

  const keys = Object.keys(values);
  const input = keys.length === 1 ? values[keys[0]] : values;
  const lastMsg = messages.length > 0 ? messages[messages.length - 1] : null;

  return {
    input: messages.length > 1 ? messages.slice(0, -1) : input,
    output: lastMsg ?? values,
    prompt,
    toolCalls,
  };
}

export function estimateTokens(state: StepState | null): { prompt: number; completion: number; total: number } | null {
  if (!state) return null;
  const text = JSON.stringify(state.channel_values ?? {});
  const approx = Math.ceil(text.length / 4);
  return { prompt: Math.floor(approx * 0.6), completion: Math.ceil(approx * 0.4), total: approx };
}
