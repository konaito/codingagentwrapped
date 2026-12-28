import type { UsageRecord } from "@t3tools/provider-core/server/usage";
import {
  codexUsageFormat,
  initialCodexScanState,
} from "../../../vendor/t3code/apps/server/src/provider/Drivers/codexUsage.ts";

export type CodexPromptKind =
  | "human"
  | "command"
  | "answer"
  | "automation"
  | "agentCreated"
  | "subagent"
  | "unattended"
  | "test";

export interface CodexPrompt {
  readonly id: string;
  readonly at: number;
  readonly kind: CodexPromptKind;
  readonly model: string | null;
}

export interface CodexFile {
  readonly session: string;
  readonly sessionKind: CodexPromptKind;
  readonly prompts: ReadonlyArray<CodexPrompt>;
  readonly turns: ReadonlyArray<{ readonly id: string; readonly startedAt: number; readonly endedAt: number }>;
  readonly usage: ReadonlyArray<UsageRecord>;
}

type Json = Record<string, unknown>;
const object = (value: unknown): Json | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : null;
const string = (value: unknown): string | null => (typeof value === "string" ? value : null);

const HUMAN_CLIENTS = new Set([
  "Codex Desktop",
  "codex-tui",
  "codex_cli_rs",
  "codex_vscode",
  "codex-chrome-extension-sidepanel",
]);
const HUMAN_THREADS = new Set(["user", "chatgpt_handoff", "voice_chat"]);

export function classifyCodexSession(meta: {
  readonly source: unknown;
  readonly originator: string | null;
  readonly threadSource: string | null;
}): CodexPromptKind {
  if (object(meta.source) && "subagent" in object(meta.source)!) return "subagent";
  if (meta.threadSource === "subagent" || meta.threadSource === "guardian_review") return "subagent";
  if (meta.threadSource === "automation") return "automation";
  if (meta.threadSource === "agent_created_thread" || meta.originator === "Claude Code")
    return "agentCreated";
  if (meta.source === "exec" || meta.originator === "codex_exec") return "unattended";
  if (meta.originator !== null && !HUMAN_CLIENTS.has(meta.originator)) return "test";
  if (meta.threadSource !== null && !HUMAN_THREADS.has(meta.threadSource)) return "automation";
  return "human";
}

const AUTOMATION = /^Automation: .*\s+Automation ID: /u;
const SKILL_ONLY = /^\[\$[^\]]+\]\([^)]*\)\s*$/u;
const EXPANDED_COMMAND = /^(?:Generate a file named AGENTS\.md|Review the current code changes)/u;

export function classifyCodexText(text: string, session: CodexPromptKind): CodexPromptKind {
  if (session !== "human") return session;
  const body = text.trimStart();
  if (body.startsWith("<heartbeat") || AUTOMATION.test(body)) return "automation";
  if (body.startsWith("from agent:")) return "agentCreated";
  if (body.startsWith("<send_user_message_question_reply")) return "answer";
  return body.startsWith("/") || SKILL_ONLY.test(body) || EXPANDED_COMMAND.test(body) ? "command" : "human";
}

const MARKERS = [
  ...codexUsageFormat.usageMarkers,
  '"UserMessage"',
  '"user_message"',
  '"task_started"',
  '"task_complete"',
  '"turn_aborted"',
];

export class CodexFileParser {
  readonly #usageState = initialCodexScanState();
  readonly #usage: UsageRecord[] = [];
  readonly #items: Array<CodexPrompt & { model: string | null }> = [];
  readonly #legacy: Array<CodexPrompt & { model: string | null }> = [];
  readonly #turns: Array<{ id: string; startedAt: number; endedAt: number }> = [];
  readonly #open = new Map<string, number>();
  #waiting: Array<{ model: string | null }> = [];
  #session: string | null = null;
  #kind: CodexPromptKind = "human";
  #model: string | null = null;

  static wants(line: Buffer): boolean {
    return MARKERS.some((marker) => line.includes(marker));
  }

  add(line: string): void {
    let row: Json | null;
    try {
      row = object(JSON.parse(line));
    } catch {
      return;
    }
    const payload = object(row?.["payload"]);
    if (!row || !payload) return;
    for (const record of codexUsageFormat.parseProjected(row, this.#usageState)) {
      this.#usage.push(record);
    }
    const at = Date.parse(string(row["timestamp"]) ?? "");
    if (!Number.isFinite(at)) return;
    if (row["type"] === "session_meta") {
      if (this.#session !== null) return;
      this.#session = string(payload["id"]) ?? string(payload["session_id"]) ?? "";
      this.#kind = classifyCodexSession({
        source: payload["source"],
        originator: string(payload["originator"]),
        threadSource: string(payload["thread_source"]),
      });
      return;
    }
    if (row["type"] === "turn_context") {
      const model = string(payload["model"]);
      if (model) {
        this.#model = model;
        for (const prompt of this.#waiting) prompt.model = model;
        this.#waiting = [];
      }
      return;
    }
    if (row["type"] !== "event_msg") return;
    const turn = string(payload["turn_id"]);
    switch (payload["type"]) {
      case "task_started":
        if (turn) this.#open.set(turn, at);
        break;
      case "task_complete":
      case "turn_aborted": {
        const startedAt = turn ? this.#open.get(turn) : undefined;
        if (turn && startedAt !== undefined && at > startedAt) {
          this.#turns.push({ id: turn, startedAt, endedAt: at });
          this.#open.delete(turn);
        }
        break;
      }
      case "item_completed": {
        const item = object(payload["item"]);
        if (item?.["type"] !== "UserMessage") break;
        const content = Array.isArray(item["content"]) ? item["content"] : [];
        const text = content.map((part) => string(object(part)?.["text"]) ?? "").join("");
        this.#prompt(this.#items, `${turn ?? ""}:${string(item["id"]) ?? at}`, at, text);
        break;
      }
      case "user_message":
        this.#prompt(this.#legacy, `legacy:${at}`, at, string(payload["message"]) ?? "");
        break;
    }
  }

  #prompt(list: Array<CodexPrompt & { model: string | null }>, id: string, at: number, text: string) {
    const prompt = { id, at, kind: classifyCodexText(text, this.#kind), model: this.#model };
    list.push(prompt);
    this.#waiting.push(prompt);
  }

  finish(): CodexFile {
    return {
      session: this.#session ?? "",
      sessionKind: this.#kind,
      prompts: this.#items.length > 0 ? this.#items : this.#legacy,
      turns: this.#turns,
      usage: this.#usage,
    };
  }
}
