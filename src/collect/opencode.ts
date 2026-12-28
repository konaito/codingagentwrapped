import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { UsageRecord } from "@t3tools/provider-core/server/usage";
import { copySqlite } from "./sqliteCopy.ts";
import type { Collected, CollectedPrompt } from "./types.ts";

const DRIVER = "opencode" as const;

interface Message {
  readonly role: "user" | "assistant";
  readonly time: { readonly created: number };
  readonly model?: { readonly modelID: string };
  readonly modelID?: string;
  readonly cost?: number;
  readonly tokens?: {
    readonly input: number;
    readonly output: number;
    readonly reasoning: number;
    readonly cache: { readonly read: number; readonly write: number };
  };
}

export function collectOpenCode(home: string, workDirectory: string): Collected {
  const prompts: CollectedPrompt[] = [];
  const usage: Array<{ thread: string; record: UsageRecord }> = [];
  let children = 0;
  const path = join(home, ".local/share/opencode/opencode.db");
  if (existsSync(path)) {
    const db = new Database(copySqlite(path, join(workDirectory, "opencode")), { readonly: true });
    const rows = db
      .query<{ id: string; thread: string; parent: string | null; data: string; text: string | null }, []>(
        `SELECT m.id, m.session_id AS thread, s.parent_id AS parent, m.data,
           (SELECT json_extract(p.data, '$.text') FROM part p
            WHERE p.message_id = m.id AND json_extract(p.data, '$.type') = 'text' ORDER BY p.id LIMIT 1) AS text
         FROM message m JOIN session s ON s.id = m.session_id`,
      )
      .all();
    db.close();
    for (const { id, thread, parent, data, text } of rows) {
      const message = JSON.parse(data) as Message;
      if (message.role === "user") {
        if (parent !== null) {
          children += 1;
          continue;
        }
        prompts.push({
          id,
          thread,
          at: message.time.created,
          driver: DRIVER,
          model: message.model?.modelID ?? null,
          untyped: (text ?? "").startsWith("/"),
        });
      } else if (message.tokens) {
        const { input, output, reasoning, cache } = message.tokens;
        usage.push({
          thread,
          record: {
            provider: "opencode",
            timestampMs: message.time.created,
            model: message.modelID ?? "",
            sessionId: thread,
            totals: {
              uncachedInputTokens: input,
              cachedInputTokens: cache.read,
              cacheCreationTokens: cache.write,
              outputTokens: output + reasoning,
              reasoningTokens: reasoning,
            },
            reportedCostUsd: message.cost && message.cost > 0 ? message.cost : null,
            speed: "standard",
            dedupeKey: id,
          },
        });
      }
    }
  }
  return {
    prompts,
    settled: [],
    turns: [],
    tasks: [],
    usage: usage.map(({ thread, record }) => ({ driver: DRIVER, thread, record })),
    counts: { human: prompts.length, subagent: children },
  };
}
