import type { UsageRecord } from "@t3tools/provider-core/server/usage";
import {
  CLAUDE_SYNTHETIC_MODEL,
  claudeUsageFormat,
} from "../../../vendor/t3code/apps/server/src/provider/Drivers/claudeUsage.ts";
import { mergeUsageCopies } from "../../../vendor/t3code/apps/server/src/usage/usageAggregation.ts";
import { prefixHash, readRelayHeader } from "../text.ts";

export type UserRowKind =
  | "human"
  | "command"
  | "unverified"
  | "unverifiedCommand"
  | "agentBrief"
  | "nested"
  | "test"
  | "peer"
  | "notification"
  | "meta"
  | "localOutput"
  | "shell"
  | "interrupted"
  | "summary"
  | "unattended";

export interface ClaudeUserRow {
  readonly id: string;
  readonly session: string;
  readonly at: number;
  readonly kind: UserRowKind;
  readonly prefix: string;
  readonly model: string | null;
  readonly firstInFile: boolean;
}

export interface ClaudeFile {
  readonly rows: ReadonlyArray<ClaudeUserRow>;
  readonly turns: ReadonlyArray<{ readonly session: string; readonly startedAt: number; readonly endedAt: number }>;
  readonly usage: ReadonlyArray<UsageRecord>;
  readonly models: ReadonlyArray<readonly [number, string]>;
}

type Json = Record<string, unknown>;

const object = (value: unknown): Json | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : null;
const string = (value: unknown): string | null => (typeof value === "string" ? value : null);

const TEMPORARY = /^(?:\/private)?\/(?:tmp|var\/folders)\//u;
const TYPED_SOURCES = new Set(["typed", "queued", "suggestion_accepted"]);
const UNATTENDED = /^sdk-/u;
const CRASH_GAP_MS = 3_600_000;

function contentText(content: unknown): { readonly text: string; readonly isToolResult: boolean } {
  if (typeof content === "string") return { text: content, isToolResult: false };
  if (!Array.isArray(content)) return { text: "", isToolResult: false };
  let text = "";
  let hasMedia = false;
  for (const block of content) {
    const entry = object(block);
    if (!entry) continue;
    if (entry["type"] === "tool_result") return { text: "", isToolResult: true };
    if (entry["type"] === "text") text += string(entry["text"]) ?? "";
    else hasMedia = true;
  }
  return { text: text || (hasMedia ? "[media]" : ""), isToolResult: false };
}

export function classifyUserText(row: {
  readonly text: string;
  readonly entrypoint: string | null;
  readonly promptSource: string | null;
  readonly origin: string | null;
  readonly isMeta: boolean;
  readonly isSummary: boolean;
  readonly isNested: boolean;
  readonly cwd: string | null;
}): UserRowKind {
  const text = row.text.trimStart();
  if (row.isSummary) return "summary";
  if (text.startsWith("[Request interrupted")) return "interrupted";
  if (/^<(?:local-command-|bash-stdout|bash-stderr)/u.test(text)) return "localOutput";
  if (text.startsWith("<bash-input")) return "shell";
  if (text.startsWith("<task-notification") || row.origin === "task-notification")
    return "notification";
  if (
    row.origin === "peer" ||
    row.origin === "coordinator" ||
    /^(?:<teammate-message|<cross-session-message|<agent-message|Another Claude session sent)/u.test(text)
  )
    return "peer";
  if (row.isMeta || row.promptSource === "system" || row.origin === "auto-continuation")
    return "meta";
  if (text === "" || text.startsWith("[Image: source:")) return "meta";
  const relay = readRelayHeader(text);
  if (relay.sender === "agent") return "agentBrief";
  if (relay.body.trimStart().startsWith("[update-resume]")) return "notification";
  if (relay.via?.endsWith("-test")) return "test";
  if (row.entrypoint !== null && UNATTENDED.test(row.entrypoint)) return "unattended";
  if (row.isNested) return "nested";
  if (row.cwd !== null && TEMPORARY.test(`${row.cwd}/`)) return "test";
  const isCommand = /^(?:\/|<command-(?:name|message)>)/u.test(relay.body.trimStart());
  const isStamped =
    row.origin === "human" ||
    (row.promptSource !== null && TYPED_SOURCES.has(row.promptSource)) ||
    row.entrypoint === "claude-desktop" ||
    row.entrypoint === "claude-vscode";
  if (isCommand) return isStamped ? "command" : "unverifiedCommand";
  return isStamped ? "human" : "unverified";
}

export class ClaudeFileParser {
  readonly #rows: Array<Omit<ClaudeUserRow, "model"> & { model: string | null }> = [];
  readonly #turns: Array<{ session: string; startedAt: number; endedAt: number }> = [];
  readonly #usage = new Map<string, UsageRecord>();
  readonly #models: Array<readonly [number, string]> = [];
  #waiting: Array<{ model: string | null }> = [];
  #open: { session: string; startedAt: number } | null = null;
  #lastAt = 0;
  #lastModel: string | null = null;
  #hasPendingTool = false;
  #closedMessage: string | null = null;
  #sawPrompt = false;
  readonly #isSidechain: boolean;

  constructor(isSidechain: boolean) {
    this.#isSidechain = isSidechain;
  }

  static wants(line: Buffer): boolean {
    return (
      line.includes('"type":"assistant"') ||
      line.includes('"type":"user"') ||
      line.includes('"queued_command"')
    );
  }

  add(line: string): void {
    let parsed: Json | null;
    try {
      parsed = object(JSON.parse(line));
    } catch {
      return;
    }
    if (!parsed) return;
    const at = Date.parse(string(parsed["timestamp"]) ?? "");
    if (!Number.isFinite(at)) return;
    const type = parsed["type"];
    if (type === "assistant") this.#assistant(parsed, at);
    else if (this.#isSidechain || parsed["isSidechain"] === true) return;
    else if (type === "user") this.#user(parsed, at);
    else if (type === "attachment") this.#attachment(parsed, at);
  }

  #assistant(row: Json, at: number) {
    for (const record of claudeUsageFormat.parseProjected(row, undefined)) {
      const key = record.dedupeKey ?? `row:${string(row["uuid"])}:${record.model}`;
      const held = this.#usage.get(key);
      this.#usage.set(key, held ? mergeUsageCopies(held, record) : { ...record, dedupeKey: key });
    }
    if (this.#isSidechain || row["isSidechain"] === true) return;
    const message = object(row["message"]);
    const model = string(message?.["model"]);
    if (model !== null && model !== CLAUDE_SYNTHETIC_MODEL) {
      if (model !== this.#lastModel) this.#models.push([at, model]);
      this.#lastModel = model;
      for (const prompt of this.#waiting) prompt.model = model;
      this.#waiting = [];
    }
    const session = string(row["sessionId"]) ?? "";
    const messageId = string(message?.["id"]);
    if (this.#open === null) {
      const last = this.#turns.at(-1);
      if (last && messageId !== null && messageId === this.#closedMessage) {
        last.endedAt = Math.max(last.endedAt, at);
        this.#lastAt = at;
        return;
      }
      this.#open = { session, startedAt: at };
    }
    this.#lastAt = Math.max(this.#lastAt, at);
    this.#hasPendingTool =
      Array.isArray(message?.["content"]) &&
      message["content"].some((block) => object(block)?.["type"] === "tool_use");
    const reason = string(message?.["stop_reason"]);
    if (reason === "end_turn" || reason === "stop_sequence" || reason === "refusal") {
      this.#closedMessage = messageId;
      this.#close(at);
    }
  }

  #close(at: number) {
    if (this.#open !== null && at > this.#open.startedAt) {
      this.#turns.push({ ...this.#open, endedAt: at });
    }
    this.#open = null;
    this.#hasPendingTool = false;
  }

  #user(row: Json, at: number) {
    const { text, isToolResult } = contentText(object(row["message"])?.["content"]);
    if (isToolResult) {
      this.#lastAt = Math.max(this.#lastAt, at);
      this.#hasPendingTool = false;
      return;
    }
    const origin = object(row["origin"]);
    const kind = classifyUserText({
      text,
      entrypoint: string(row["entrypoint"]),
      promptSource: string(row["promptSource"]),
      origin: string(origin?.["kind"]) ?? string(row["origin"]),
      isMeta: row["isMeta"] === true,
      isSummary: row["isCompactSummary"] === true,
      isNested: row["nestedSession"] === true,
      cwd: string(row["cwd"]),
    });
    const session = string(row["sessionId"]) ?? "";
    if (kind === "interrupted") this.#close(Math.max(this.#lastAt, this.#open?.startedAt ?? 0));
    else if (kind !== "localOutput" && kind !== "shell" && kind !== "summary" && !(kind === "meta" && this.#open)) {
      if (this.#open !== null && (this.#hasPendingTool || at - this.#lastAt > CRASH_GAP_MS)) {
        this.#close(this.#lastAt);
      }
      if (this.#open === null && kind !== "meta") {
        this.#open = { session, startedAt: at };
        this.#lastAt = at;
        this.#closedMessage = null;
      }
    }
    this.#push(string(row["uuid"]) ?? `${session}:${at}`, session, at, kind, text);
  }

  #attachment(row: Json, at: number) {
    const attachment = object(row["attachment"]);
    if (attachment?.["type"] !== "queued_command" || attachment["commandMode"] !== "prompt") return;
    const { text } = contentText(attachment["prompt"]);
    const origin = object(attachment["origin"]);
    const kind = classifyUserText({
      text,
      entrypoint: string(row["entrypoint"]),
      promptSource: null,
      origin: string(origin?.["kind"]),
      isMeta: attachment["isMeta"] === true,
      isSummary: false,
      isNested: row["nestedSession"] === true,
      cwd: string(row["cwd"]),
    });
    const session = string(row["sessionId"]) ?? "";
    const sentAt = Date.parse(string(attachment["timestamp"]) ?? "");
    this.#push(
      string(attachment["source_uuid"]) ?? string(row["uuid"]) ?? `${session}:${at}`,
      session,
      Number.isFinite(sentAt) ? Math.min(sentAt, at) : at,
      kind,
      text,
    );
  }

  #push(id: string, session: string, at: number, kind: UserRowKind, text: string) {
    const isPrompt = kind !== "localOutput" && kind !== "interrupted" && kind !== "summary" && kind !== "meta" && kind !== "notification" && kind !== "peer";
    const row = {
      id,
      session,
      at,
      kind,
      prefix: prefixHash(readRelayHeader(text.trimStart()).body),
      model: null as string | null,
      firstInFile: isPrompt && !this.#sawPrompt,
    };
    if (isPrompt) this.#sawPrompt = true;
    this.#rows.push(row);
    this.#waiting.push(row);
  }

  finish(): ClaudeFile {
    this.#close(this.#lastAt);
    for (const prompt of this.#waiting) prompt.model = this.#lastModel;
    return {
      rows: this.#rows,
      turns: this.#turns,
      usage: Array.from(this.#usage.values()),
      models: this.#models,
    };
  }
}
