import { Database } from "bun:sqlite";
import { existsSync, globSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { readCursorStamp } from "./cursorStamp.ts";
import { classifyCursorQuery, isCursorSubagentBrief } from "./cursorText.ts";
import { copySqlite } from "./sqliteCopy.ts";
import type { Collected, CollectedPrompt } from "./types.ts";

const DRIVER = "cursor" as const;

export function collectCursor(home: string, workDirectory: string): Collected {
  const prompts = new Map<string, CollectedPrompt>();
  let undated = 0;
  let automatic = 0;
  const state = join(home, "Library/Application Support/Cursor/User/globalStorage/state.vscdb");
  const threads = new Set<string>();
  if (existsSync(state)) {
    const db = new Database(copySqlite(state, join(workDirectory, "cursor")), { readonly: true });
    const rows = db
      .query<{ key: string; text: string | null; model: string | null; at: string | null }, []>(
        `SELECT key, json_extract(value, '$.text') AS text, json_extract(value, '$.modelInfo.modelName') AS model,
           json_extract(value, '$.createdAt') AS at
         FROM cursorDiskKV WHERE key LIKE 'bubbleId:%' AND json_extract(value, '$.type') = 1`,
      )
      .all();
    db.close();
    for (const { key, text, model, at } of rows) {
      const [, thread = "", bubble = ""] = key.split(":");
      const sentAt = Date.parse(at ?? "");
      if (!Number.isFinite(sentAt)) {
        undated += 1;
        continue;
      }
      threads.add(thread);
      prompts.set(bubble, {
        id: bubble,
        thread,
        at: sentAt,
        driver: DRIVER,
        model,
        untyped: (text ?? "").trimStart().startsWith("/"),
      });
    }
  }
  for (const path of globSync(`${home}/.cursor/projects/*/agent-transcripts/*/*.jsonl`)) {
    const thread = basename(path, ".jsonl");
    if (threads.has(thread)) continue;
    let isSubagent: boolean | null = null;
    for (const [index, line] of readFileSync(path, "utf8").split("\n").entries()) {
      if (line === "") continue;
      const row = JSON.parse(line) as {
        role?: string;
        message?: { content?: ReadonlyArray<{ type?: string; text?: string }> };
      };
      if (row.role !== "user") continue;
      const text = (row.message?.content ?? []).map((part) => part.text ?? "").join("");
      const query = /<user_query>\s*([\s\S]*?)\s*<\/user_query>/u.exec(text);
      if (!query) continue;
      isSubagent ??= isCursorSubagentBrief(query[1]!);
      const kind = classifyCursorQuery(query[1]!, isSubagent);
      if (kind === "notification" || kind === "subagent") {
        automatic += 1;
        continue;
      }
      const at = readCursorStamp(text);
      if (at === null) {
        undated += 1;
        continue;
      }
      const id = `cursor:${thread}:${index}`;
      prompts.set(id, { id, thread, at, driver: DRIVER, model: null, untyped: kind === "command" });
    }
  }
  const list = Array.from(prompts.values());
  return {
    prompts: list,
    settled: [],
    turns: [],
    tasks: [],
    usage: [],
    counts: {
      human: list.filter(({ untyped }) => !untyped).length,
      command: list.filter(({ untyped }) => untyped).length,
      undated,
      automatic,
    },
  };
}
