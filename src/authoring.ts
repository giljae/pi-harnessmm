/**
 * Policy v10 authoring adapter.
 *
 * v10 puts the bank in the `terminal` tool arguments as `chisel_plan`, not in a
 * `<CHISEL_PLAN>` text tag. `parseBank` is parity-tested against the reference
 * and stays untouched, so this moves a v10 `chisel_plan` into a synthetic text
 * bank and strips it from the arguments before the root executes.
 */
import type { AuthoringMessage } from "./bank.ts";

type ToolCallPart = Extract<AuthoringMessage["content"][number], { type: "tool-call" }>;

export function withChiselPlan(message: AuthoringMessage | null, policyVersion: number): AuthoringMessage | null {
  if (!message || policyVersion < 10) return message;
  const calls = message.content.filter((part): part is ToolCallPart => part.type === "tool-call");
  if (calls.length !== 1) return message;
  let parsed: unknown;
  try {
    parsed = JSON.parse(calls[0].arguments);
  } catch {
    return message;
  }
  if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as { chisel_plan?: unknown }).chisel_plan)) return message;
  const { chisel_plan, ...rest } = parsed as Record<string, unknown> & { chisel_plan: unknown[] };
  const content = message.content.map(part =>
    part.type === "tool-call" && part.id === calls[0].id ? { ...part, arguments: JSON.stringify(rest) } : part,
  );
  content.push({ type: "text", text: `<CHISEL_PLAN>{"candidates":${JSON.stringify(chisel_plan)}}</CHISEL_PLAN>` });
  return { ...message, content };
}
