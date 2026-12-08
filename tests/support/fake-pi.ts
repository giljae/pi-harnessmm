/**
 * Minimal fake `ExtensionAPI` / `ExtensionContext` for extension-level tests.
 *
 * The extension is loaded by calling its default export with `api`. Handlers are
 * captured so a test can invoke `tool_call` / `tool_result` directly. Only the
 * surface `extensions/harnessmm.ts` uses is implemented.
 */
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

type Handler = (event: any, ctx: any) => unknown;

export interface FakePi {
  api: ExtensionAPI;
  handlers: Map<string, Handler[]>;
  tools: Map<string, any>;
  commands: Map<string, any>;
  entries: Array<{ type: string; data: unknown }>;
}

export interface FakePiOptions {
  /** Names the fake `getActiveTools()` reports. */
  activeTools?: string[];
}

export function createFakePi(options: FakePiOptions = {}): FakePi {
  const handlers = new Map<string, Handler[]>();
  const tools = new Map<string, any>();
  const commands = new Map<string, any>();
  const entries: Array<{ type: string; data: unknown }> = [];
  const api = {
    on(event: string, handler: Handler) {
      const list = handlers.get(event) ?? [];
      list.push(handler);
      handlers.set(event, list);
    },
    registerTool(tool: { name: string }) {
      tools.set(tool.name, tool);
    },
    registerCommand(name: string, command: unknown) {
      commands.set(name, command);
    },
    appendEntry(type: string, data: unknown) {
      entries.push({ type, data });
    },
    getActiveTools: () => options.activeTools ?? ["terminal", "read", "edit", "grep", "find", "ls", "write", "bash"],
  };
  return { api: api as unknown as ExtensionAPI, handlers, tools, commands, entries };
}

export interface FakeContextOptions {
  /** Reply the single-token selector returns. */
  reply?: string;
  /** Receipt a tool execution returns, keyed by tool name. Defaults to success. */
  receipts?: Record<string, { return_code: number; stdout: string; stderr: string | null }>;
  /** Tool names whose execution fails with the given message. */
  errors?: Record<string, string>;
  /** Classifier model the registry reports, or undefined for none. */
  classifierModel?: unknown;
  /** Canned classifier answer. */
  classifier?: { choice: string; confidence: number; stopReason?: string };
}

export type FakeCtx = ExtensionContext & {
  executed: Array<{ name: string; args: unknown }>;
  executeTool: (name: string, args: unknown, options?: unknown) => Promise<{ result: { content: Array<{ type: string; text: string }> }; isError: boolean }>;
};

export function createFakeCtx(branch: unknown[], options: FakeContextOptions = {}): FakeCtx {
  const executed: Array<{ name: string; args: unknown }> = [];
  const ctx = {
    cwd: process.cwd(),
    sessionManager: {
      getBranch: () => branch,
      getSessionId: () => "fake-session",
    },
    executeTool: async (name: string, args: unknown) => {
      executed.push({ name, args });
      const failure = options.errors?.[name];
      if (failure !== undefined) {
        return { result: { content: [{ type: "text", text: failure }] }, isError: true };
      }
      const receipt = options.receipts?.[name] ?? { return_code: 0, stdout: "", stderr: null };
      return {
        result: { content: [{ type: "text", text: JSON.stringify(receipt) }] },
        isError: false,
      };
    },
    model: { id: "fake-model" },
    modelRegistry: {
      complete: async () => ({
        content: [{ type: "text", text: options.reply ?? "?" }],
        usage: { input: 1, output: 1, totalTokens: 2 },
      }),
      findOfType: (type: string) => (type === "classifier" ? (options.classifierModel ?? null) : null),
      getAvailableOfType: (type: string) => (type === "classifier" && options.classifierModel ? [options.classifierModel] : []),
      classify: async () => {
        const c = options.classifier;
        if (!c || c.stopReason === "error") return { answers: {}, stopReason: c?.stopReason ?? "stop" };
        return {
          answers: { next: { type: "choice", choice: c.choice, probabilities: { [c.choice]: c.confidence }, confidence: c.confidence } },
          stopReason: "stop",
        };
      },
    },
    ui: { notify: () => {} },
    executed,
  };
  return ctx as unknown as FakeCtx;
}
