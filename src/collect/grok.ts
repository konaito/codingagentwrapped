import { globSync, readFileSync } from "node:fs";
import { grokUsageFormat } from "../../vendor/t3code/apps/server/src/usage/grokTranscriptUsage.ts";
import type { UsageRecord } from "@t3tools/provider-core/server/usage";
import type { Collected, CollectedPrompt, CollectedTurn } from "./types.ts";

interface GrokLine {
  readonly timestamp?: number;
  readonly params?: {
    readonly sessionId?: string;
    readonly _meta?: { readonly agentTimestampMs?: number };
    readonly update?: {
      readonly sessionUpdate?: string;
      readonly prompt_id?: string;
      readonly content?: { readonly text?: string };
      readonly _meta?: { readonly modelId?: string; readonly promptIndex?: number };
    };
  };
}

const DRIVER = "grok" as const;

export function parseGrokUpdates(text: string) {
  const prompts: CollectedPrompt[] = [];
  const turns: CollectedTurn[] = [];
  const usage: UsageRecord[] = [];
  let startedAt: number | null = null;
  let lastIndex: number | null = null;
  for (const line of text.split("\n")) {
    if (line === "") continue;
    const row = JSON.parse(line) as GrokLine;
    const update = row.params?.update;
    const thread = row.params?.sessionId ?? "";
    const at = row.params?._meta?.agentTimestampMs ?? (row.timestamp ?? 0) * 1000;
    if (update?.sessionUpdate === "user_message_chunk") {
      const index = update._meta?.promptIndex ?? null;
      if (index !== null && index === lastIndex) continue;
      lastIndex = index;
      startedAt ??= at;
      prompts.push({
        id: `grok:${thread}:${index ?? at}`,
        thread,
        at,
        driver: DRIVER,
        model: update._meta?.modelId ?? "grok",
        untyped: (update.content?.text ?? "").trimStart().startsWith("/"),
      });
    } else if (update?.sessionUpdate === "turn_completed") {
      if (startedAt !== null && at > startedAt) {
        turns.push({ id: `grok:${thread}:${startedAt}`, thread, startedAt, endedAt: at });
      }
      startedAt = null;
      usage.push(...grokUsageFormat.parseProjected(row, undefined));
    }
  }
  return { prompts, turns, usage };
}

export function collectGrok(home: string): Collected {
  const parsed = globSync(`${home}/.grok/sessions/*/*/updates.jsonl`).map((path) =>
    parseGrokUpdates(readFileSync(path, "utf8")),
  );
  const prompts = parsed.flatMap((file) => file.prompts);
  return {
    prompts,
    settled: [],
    turns: parsed.flatMap((file) => file.turns),
    tasks: [],
    usage: parsed.flatMap((file) =>
      file.usage.map((record) => ({ driver: DRIVER, thread: record.sessionId, record })),
    ),
    counts: {
      human: prompts.filter(({ untyped }) => !untyped).length,
      command: prompts.filter(({ untyped }) => untyped).length,
    },
  };
}
