/**
 * Normalize any pi tool result into the canonical receipt the guards read:
 * `{ return_code, stdout, stderr }`.
 *
 * `terminal` already returns that shape as JSON text; every other tool is mapped
 * to it: success is `return_code` 0, failure is 1, and the model-facing text
 * becomes `stdout` (and `stderr` when the call failed). Guards therefore keep
 * one vocabulary across tools.
 */
import type { TerminalReceipt } from "./terminal.ts";

export interface ToolResultLike {
  isError?: boolean;
  content?: unknown;
}

/** Join the text parts of a pi tool result, ignoring non-text parts. */
function joinText(content: unknown): string {
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (part): part is { type: string; text: string } =>
        !!part && typeof part === "object" && (part as { type?: unknown }).type === "text" && typeof (part as { text?: unknown }).text === "string",
    )
    .map(part => part.text)
    .join("\n");
}

/** Decode a `terminal` result body into its exact receipt, or null if it is not one. */
function terminalReceipt(text: string): TerminalReceipt | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const value = parsed as Record<string, unknown>;
  if (!Number.isSafeInteger(value.return_code) || typeof value.stdout !== "string") return null;
  return {
    return_code: value.return_code as number,
    stdout: value.stdout,
    stderr: typeof value.stderr === "string" ? value.stderr : null,
  };
}

/** The canonical receipt for one tool result. */
export function normalizeReceipt(toolName: string, result: ToolResultLike): TerminalReceipt {
  const text = joinText(result?.content);
  if (toolName === "terminal") {
    const receipt = terminalReceipt(text);
    if (receipt) return receipt;
  }
  const failed = result?.isError === true;
  return { return_code: failed ? 1 : 0, stdout: text, stderr: failed ? text : null };
}
