/**
 * Pure helpers for the opt-in measurement harness.
 *
 * pi's `--mode json` stream carries one record per line; a completed assistant
 * message carries its usage. The harness sums those for a complete-task token
 * count. A run that reports no assistant usage returns `null`, never `0`, so a
 * missing measurement cannot be mistaken for a free one.
 */
export interface Usage {
  tokens: number | null;
  assistantMessages: number;
}

/** Sum assistant `message_end` usage in one run's JSONL output. */
export function usageFromJsonl(text: string): Usage {
  let tokens = 0;
  let assistantMessages = 0;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let event: any;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (event?.type !== "message_end" || event.message?.role !== "assistant") continue;
    const total = event.message.usage?.totalTokens;
    if (typeof total === "number" && Number.isFinite(total)) {
      tokens += total;
      assistantMessages += 1;
    }
  }
  return { tokens: assistantMessages > 0 ? tokens : null, assistantMessages };
}

/** The argv for one measured `pi` run. */
export function piArgs(prompt: string): string[] {
  return ["--mode", "json", "--print", "--no-session", prompt];
}

/** The environment that selects the tool scope for one measured run. */
export function scopeEnv(scope: string): Record<string, string> {
  return { HARNESSMM_TOOL_SCOPE: scope };
}
