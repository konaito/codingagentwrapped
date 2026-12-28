import { existsSync, readFileSync } from "node:fs";
import { mergeUsageCopies } from "../../../vendor/t3code/apps/server/src/usage/usageAggregation.ts";
import type { UsageRecord } from "@t3tools/provider-core/server/usage";
import type { AgentRegistry } from "../registry.ts";
import { prefixHash, readRelayHeader } from "../text.ts";
import type { Collected, CollectedPrompt, CollectedTask, CollectedTurn } from "../types.ts";
import type { ClaudeFile, ClaudeUserRow } from "./parse.ts";

const DRIVER = "claudeAgent" as const;
const MATCH_WINDOW_MS = 120_000;
const QUEUED_WINDOW_MS = 7_200_000;
const TEMPORARY = /^(?:\/private)?\/(?:tmp|var\/folders)\//u;

export interface TypedEntry {
  readonly at: number;
  readonly text: string;
  readonly project: string;
}

/** Claude Code の TUI が打鍵のたびに書く入力履歴。セッションごとに古い順。 */
export function readTypedHistory(path: string): ReadonlyMap<string, ReadonlyArray<TypedEntry>> | null {
  if (!existsSync(path)) return null;
  const sessions = new Map<string, TypedEntry[]>();
  for (const line of readFileSync(path, "utf8").split("\n")) {
    if (line === "") continue;
    let entry: { display?: unknown; timestamp?: unknown; sessionId?: unknown; project?: unknown };
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (typeof entry.display !== "string" || typeof entry.timestamp !== "number") continue;
    if (typeof entry.sessionId !== "string") continue;
    const list = sessions.get(entry.sessionId) ?? [];
    list.push({
      at: entry.timestamp,
      text: entry.display,
      project: typeof entry.project === "string" ? entry.project : "",
    });
    sessions.set(entry.sessionId, list);
  }
  for (const list of sessions.values()) list.sort((a, b) => a.at - b.at);
  return sessions;
}

function wasTyped(row: ClaudeUserRow, typed: ReadonlyArray<TypedEntry & { prefix: string }>): boolean {
  if (row.kind === "unverifiedCommand") {
    return typed.some(({ at, text }) => text.startsWith("/") && Math.abs(at - row.at) < MATCH_WINDOW_MS);
  }
  return typed.some(
    ({ at, text, prefix }) =>
      (prefix === row.prefix && row.at - at < QUEUED_WINDOW_MS && at - row.at < MATCH_WINDOW_MS) ||
      (/\[(?:Pasted|Image)/u.test(text) && Math.abs(at - row.at) < MATCH_WINDOW_MS),
  );
}

export function collectClaude(
  files: ReadonlyArray<ClaudeFile>,
  typedHistory: ReadonlyMap<string, ReadonlyArray<TypedEntry>> | null,
  registry: AgentRegistry,
): Collected {
  const counts: Record<string, number> = {};
  const count = (name: string) => {
    counts[name] = (counts[name] ?? 0) + 1;
  };
  const prefixed = new Map(
    Array.from(typedHistory ?? [], ([session, list]) => [
      session,
      list.map((entry) => ({ ...entry, prefix: prefixHash(readRelayHeader(entry.text).body) })),
    ]),
  );

  const rows = files.flatMap((file) => file.rows).sort((a, b) => a.at - b.at);
  const seen = new Set<string>();
  const sessionsOnDisk = new Set<string>();
  const briefed = new Set<string>();
  const prompts: CollectedPrompt[] = [];
  for (const row of rows) {
    sessionsOnDisk.add(row.session);
    const copy = `${row.at}:${row.prefix}`;
    if (seen.has(row.id) || seen.has(copy)) {
      count("duplicate");
      continue;
    }
    seen.add(row.id);
    seen.add(copy);
    let kind = row.kind;
    const isFirstOfChild = registry.isChild(row.session) && !briefed.has(row.session);
    if (isFirstOfChild && (kind === "human" || kind === "unverified" || kind === "agentBrief")) {
      briefed.add(row.session);
      kind = "agentBrief";
    }
    if (kind === "unverified" || kind === "unverifiedCommand") {
      const isTyped = typedHistory === null || wasTyped(row, prefixed.get(row.session) ?? []);
      if (!isTyped) {
        count("notInTypedHistory");
        continue;
      }
      kind = kind === "unverified" ? "human" : "command";
    }
    count(kind);
    if (kind !== "human" && kind !== "command") continue;
    prompts.push({
      id: row.id,
      thread: row.session,
      at: row.at,
      driver: DRIVER,
      model: row.model,
      untyped: kind === "command",
    });
  }

  for (const [session, list] of typedHistory ?? []) {
    if (sessionsOnDisk.has(session)) continue;
    for (const [index, entry] of list.entries()) {
      const relay = readRelayHeader(entry.text);
      const body = relay.body.trimStart();
      if (relay.sender === "agent" || (index === 0 && registry.isChild(session))) count("lost:agentBrief");
      else if (relay.via?.endsWith("-test") || TEMPORARY.test(`${entry.project}/`)) count("lost:test");
      else if (body.startsWith("!") || body === "") count("lost:shell");
      else {
        const isCommand = body.startsWith("/");
        count(isCommand ? "lost:command" : "lost:human");
        prompts.push({
          id: `typed:${session}:${entry.at}:${index}`,
          thread: session,
          at: entry.at,
          driver: DRIVER,
          model: null,
          untyped: isCommand,
        });
      }
    }
  }

  const turns = new Map<string, CollectedTurn>();
  const modelsBySession = new Map<string, Array<readonly [number, string]>>();
  const lastEnd = new Map<string, number>();
  for (const file of files) {
    for (const { session, startedAt, endedAt } of file.turns) {
      const id = `${startedAt}:${endedAt}`;
      if (!turns.has(id)) turns.set(id, { id, thread: session, startedAt, endedAt });
      lastEnd.set(session, Math.max(lastEnd.get(session) ?? 0, endedAt));
    }
    const session = file.rows[0]?.session ?? file.turns[0]?.session;
    if (session !== undefined && file.models.length > 0) {
      modelsBySession.set(session, [...(modelsBySession.get(session) ?? []), ...file.models]);
    }
  }
  const modelAt = (session: string, at: number): string | null => {
    const list = (modelsBySession.get(session) ?? []).toSorted((a, b) => a[0] - b[0]);
    return (list.findLast(([since]) => since <= at) ?? list[0])?.[1] ?? null;
  };
  const tasks = registry.children.flatMap(({ session, parent, createdAt }): CollectedTask[] => {
    const at = lastEnd.get(session);
    if (at === undefined) return [];
    return [
      {
        thread: parent,
        at,
        from: { driver: DRIVER, model: modelAt(parent, createdAt) },
        to: { driver: DRIVER, model: modelAt(session, createdAt) },
      },
    ];
  });

  const usage = new Map<string, UsageRecord>();
  for (const file of files) {
    for (const record of file.usage) {
      const held = usage.get(record.dedupeKey!);
      if (held) {
        count("usage:copy");
        const [first, second] = held.timestampMs <= record.timestampMs ? [held, record] : [record, held];
        usage.set(record.dedupeKey!, mergeUsageCopies(first, second));
      } else usage.set(record.dedupeKey!, record);
    }
  }

  return {
    prompts,
    settled: [],
    turns: Array.from(turns.values()),
    tasks,
    usage: Array.from(usage.values(), (record) => ({ driver: DRIVER, thread: record.sessionId, record })),
    counts,
  };
}
