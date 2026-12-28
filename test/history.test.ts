import { buildWrappedReport } from "@t3tools/shared/wrappedReport";
import { describe, expect, it } from "vitest";
import { readCursorStamp } from "../src/collect/cursorStamp.ts";
import { classifyCursorQuery, isCursorSubagentBrief } from "../src/collect/cursorText.ts";
import { parseGrokUpdates } from "../src/collect/grok.ts";
import type { Collected, CollectedPrompt } from "../src/collect/types.ts";
import { buildHistory } from "../src/history.ts";
import { resolveModel } from "../src/modelNames.ts";
import { parseRateTable } from "../vendor/t3code/apps/server/src/usage/usagePricing.ts";

const table = parseRateTable({
  "claude-opus-5-5": {
    litellm_provider: "anthropic",
    input_cost_per_token: 0.000005,
    output_cost_per_token: 0.000025,
    cache_read_input_token_cost: 0.0000005,
    cache_creation_input_token_cost: 0.00000625,
  },
});
const DAY = 86_400_000;
const START = Date.parse("2026-12-01T03:00:00Z");
const EMPTY: Collected = { prompts: [], settled: [], turns: [], tasks: [], usage: [], counts: {} };
const prompt = (index: number, extra: Partial<CollectedPrompt> = {}): CollectedPrompt => ({
  id: `p${index}`,
  thread: "s1",
  at: START + index * 60_000,
  driver: "claudeAgent",
  model: "claude-opus-5-5",
  untyped: false,
  ...extra,
});
const usage = (model: string, output: number) => ({
  driver: "claudeAgent" as const,
  thread: "s1",
  record: {
    provider: "claude" as const,
    timestampMs: START,
    model,
    sessionId: "s1",
    totals: { uncachedInputTokens: 0, cachedInputTokens: 0, cacheCreationTokens: 0, outputTokens: output, reasoningTokens: 0 },
    reportedCostUsd: null,
    speed: "standard" as const,
    dedupeKey: null,
  },
});

describe("本家の形への変換", () => {
  it("集計の期間の外を落とす", () => {
    const { history } = buildHistory(
      [{ ...EMPTY, prompts: [prompt(0), prompt(1, { at: START - 400 * DAY }), prompt(2, { at: START + 30 * DAY })] }],
      table,
    );
    expect(history.prompts).toHaveLength(1);
  });

  it("モデルの分からないプロンプトは、名前を付けずに系統だけ残す", () => {
    const { history } = buildHistory([{ ...EMPTY, prompts: [prompt(0, { model: null })] }], table);
    expect(history.prompts).toEqual([{ t: 0, at: START, f: "claude" }]);
  });

  it("単価の無いモデルは金額に入れず、件数とトークン数を残す", () => {
    const built = buildHistory([{ ...EMPTY, usage: [usage("claude-opus-5-5", 1_000_000), usage("unknown", 500)] }], table);
    expect(built.history.spend?.items).toMatchObject([{ usd: 25 }]);
    expect(built.pricing.find(({ isPriced }) => !isPriced)).toMatchObject({ model: "unknown", tokens: 500 });
  });

  it("本家の報告は、2秒未満の連投を1件とし、朝6時で日を分ける", () => {
    const prompts = Array.from({ length: 25 }, (_, index) => prompt(index));
    const burst = prompt(99, { at: START + 500 });
    const beforeSix = prompt(98, { at: Date.parse("2026-12-01T20:30:00Z") });
    const { history } = buildHistory([{ ...EMPTY, prompts: [...prompts, burst, beforeSix] }], table);
    const report = buildWrappedReport([history], "Asia/Tokyo");
    expect(report.prompts).toBe(26);
    expect(report.daily).toEqual([{ day: "2026-12-01", prompts: 26 }]);
  });
});

describe("モデル名", () => {
  it.each([
    ["claudeAgent", "claude-haiku-4-5-20251001", "Haiku 4.5"],
    ["claudeAgent", "claude-opus-5-5[1m]", "Opus 5.5"],
    ["cursor", "composer-1", "Grok Build"],
  ])("%s の %s は %s", (driver, id, name) => {
    expect(resolveModel(driver, id)?.name).toBe(name);
  });

  it("名簿に無いモデルには名前を付けない", () => {
    expect(resolveModel("opencode", "glm-4.6")).toBeNull();
  });
});

describe("ほかのツール", () => {
  it("Cursor の時刻を時差つきで読む", () => {
    expect(readCursorStamp("<timestamp>Monday, Jun 8, 2026, 3:26 PM (UTC+9)</timestamp>")).toBe(
      Date.parse("2026-06-08T06:26:00Z"),
    );
    expect(readCursorStamp("<user_query>x</user_query>")).toBeNull();
  });

  it("Cursor の subagent への指示と、完了後の定型文を人の文にしない", () => {
    expect(isCursorSubagentBrief("You are implementing Task 4: CSS")).toBe(true);
    expect(isCursorSubagentBrief("起動して")).toBe(false);
    expect(classifyCursorQuery("直して", true)).toBe("subagent");
    expect(classifyCursorQuery("Briefly inform the user about the task result and", false)).toBe("notification");
    expect(classifyCursorQuery("/push", false)).toBe("command");
    expect(classifyCursorQuery("起動して", false)).toBe("human");
  });

  it("Grok の分割された1つの入力を1件にする", () => {
    const line = (ms: number, update: object) =>
      JSON.stringify({ timestamp: ms / 1000, params: { sessionId: "g", _meta: { agentTimestampMs: ms }, update } });
    const chunk = (text: string) => ({
      sessionUpdate: "user_message_chunk",
      content: { text },
      _meta: { modelId: "grok-4.7-build", promptIndex: 0 },
    });
    const result = parseGrokUpdates(
      [
        line(START, chunk("a")),
        line(START + 5, chunk("b")),
        line(START + 9000, { sessionUpdate: "turn_completed", prompt_id: "x" }),
      ].join("\n"),
    );
    expect(result.prompts).toHaveLength(1);
    expect(result.turns).toMatchObject([{ startedAt: START, endedAt: START + 9000 }]);
  });
});
