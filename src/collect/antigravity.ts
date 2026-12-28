import { BunServices } from "@effect/platform-bun";
import * as Effect from "effect/Effect";
import { existsSync, globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readAntigravityUsage } from "../../vendor/t3code/apps/server/src/provider/Drivers/antigravityUsageReader.ts";
import { copySqlite } from "./sqliteCopy.ts";
import type { Collected, CollectedPrompt } from "./types.ts";

const DRIVER = "antigravity" as const;

export async function collectAntigravity(home: string, workDirectory: string): Promise<Collected> {
  const directory = join(workDirectory, "antigravity");
  for (const path of globSync(`${home}/.gemini/{antigravity,antigravity-cli}/conversations/*.db`)) {
    copySqlite(path, directory);
  }
  const read = existsSync(directory)
    ? await Effect.runPromise(
        readAntigravityUsage([directory], 0).pipe(Effect.provide(BunServices.layer)),
      )
    : { files: [], errors: [] };
  const usage = read.files.flatMap((file) => file.records);
  const modelOf = (thread: string, at: number) => {
    const records = usage.filter(({ sessionId }) => sessionId === thread);
    return (records.find(({ timestampMs }) => timestampMs >= at) ?? records.at(-1))?.model ?? null;
  };
  const typed = join(home, ".gemini/antigravity-cli/history.jsonl");
  const prompts: CollectedPrompt[] = [];
  if (existsSync(typed)) {
    for (const [index, line] of readFileSync(typed, "utf8").split("\n").entries()) {
      if (line === "") continue;
      const row = JSON.parse(line) as {
        display: string;
        timestamp: number;
        conversationId?: string;
        type?: string;
      };
      if (!row.conversationId) continue;
      prompts.push({
        id: `antigravity:${index}`,
        thread: row.conversationId,
        at: row.timestamp,
        driver: DRIVER,
        model: modelOf(row.conversationId, row.timestamp),
        untyped: row.type === "slash_command" || row.display.startsWith("/"),
      });
    }
  }
  return {
    prompts,
    settled: [],
    turns: [],
    tasks: [],
    usage: usage.map((record) => ({ driver: DRIVER, thread: record.sessionId, record })),
    counts: {
      human: prompts.filter(({ untyped }) => !untyped).length,
      command: prompts.filter(({ untyped }) => untyped).length,
      unreadable: read.errors.length,
    },
  };
}
