/**
 * Configurable tool scope for bank candidates.
 *
 * `reference` reproduces the upstream guarantee: a bank may name only
 * `terminal`. `curated` adds the inspect, read and mutate tools the upstream
 * `actionType` allow-list recognises. `any` allows every active tool.
 *
 * The scope is separate configuration, not a field of the frozen policy: adding
 * a key there would break the byte-parity contract with the reference.
 */
export type ToolScope = "reference" | "curated" | "any";

export const CURATED_TOOL_NAMES: readonly string[] = [
  "terminal",
  "bash",
  "read",
  "grep",
  "find",
  "ls",
  "edit",
  "write",
];

/** Parse the scope from its environment value. An unknown value fails closed. */
export function parseToolScope(value: string | undefined): ToolScope {
  if (value === undefined || value === "") return "reference";
  if (value === "reference" || value === "curated" || value === "any") return value;
  throw new Error(`Invalid HARNESSMM_TOOL_SCOPE: ${value}`);
}

/** The subset of the session's active tools a bank may name, in active order. */
export function allowedToolNames(scope: ToolScope, available: readonly string[]): string[] {
  if (scope === "reference") return available.filter(name => name === "terminal");
  if (scope === "curated") return available.filter(name => CURATED_TOOL_NAMES.includes(name));
  return [...available];
}
