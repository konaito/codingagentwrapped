import type { UsageRecord } from "@t3tools/provider-core/server/usage";
import type { Collected, CollectedPrompt, CollectedTurn } from "../types.ts";
import type { CodexFile } from "./parse.ts";

const DRIVER = "codex" as const;

const usageSignature = ({ timestampMs, model, totals }: UsageRecord) =>
  [
    timestampMs,
    model,
    totals.uncachedInputTokens,
    totals.cachedInputTokens,
    totals.cacheCreationTokens,
    totals.outputTokens,
  ].join(":");

/** 同じ会話が別のセッション ID のファイルにも写されるので、項目の ID と、時刻とトークン数の組で1回にする。 */
export function collectCodex(files: ReadonlyArray<CodexFile>): Collected {
  const counts: Record<string, number> = {};
  const count = (name: string) => {
    counts[name] = (counts[name] ?? 0) + 1;
  };
  const ordered = files.toSorted((a, b) => (a.turns[0]?.startedAt ?? 0) - (b.turns[0]?.startedAt ?? 0));
  const prompts = new Map<string, CollectedPrompt>();
  const turns = new Map<string, CollectedTurn>();
  const usage = new Map<string, { thread: string; record: UsageRecord }>();
  for (const file of ordered) {
    for (const prompt of file.prompts) {
      if (prompts.has(prompt.id)) {
        count("duplicate");
        continue;
      }
      count(prompt.kind);
      if (prompt.kind !== "human" && prompt.kind !== "command" && prompt.kind !== "answer") continue;
      prompts.set(prompt.id, {
        id: prompt.id,
        thread: file.session,
        at: prompt.at,
        driver: DRIVER,
        model: prompt.model,
        untyped: prompt.kind !== "human",
      });
    }
    if (file.sessionKind !== "subagent") {
      for (const { id, startedAt, endedAt } of file.turns) {
        if (!turns.has(id)) turns.set(id, { id, thread: file.session, startedAt, endedAt });
      }
    }
    for (const record of file.usage) {
      const key = usageSignature(record);
      if (usage.has(key)) count("usage:copy");
      else usage.set(key, { thread: file.session, record });
    }
  }
  return {
    prompts: Array.from(prompts.values()),
    settled: [],
    turns: Array.from(turns.values()),
    tasks: [],
    usage: Array.from(usage.values(), ({ thread, record }) => ({ driver: DRIVER, thread, record })),
    counts,
  };
}
