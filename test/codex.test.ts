import { describe, expect, it } from "vitest";
import { collectCodex } from "../src/collect/codex/collect.ts";
import { classifyCodexSession, classifyCodexText, CodexFileParser } from "../src/collect/codex/parse.ts";

const START = Date.parse("2026-12-01T00:00:00Z");
const row = (seconds: number, type: string, payload: object) => ({
  timestamp: new Date(START + seconds * 1000).toISOString(),
  type,
  payload,
});
const message = (seconds: number, id: string, text: string) =>
  row(seconds, "event_msg", {
    type: "item_completed",
    turn_id: "t1",
    item: { type: "UserMessage", id, content: [{ type: "text", text }] },
  });

function session(id: string, meta: object = { originator: "codex-tui", source: "cli" }) {
  const parser = new CodexFileParser();
  for (const entry of [
    row(0, "session_meta", { id, ...meta }),
    row(1, "event_msg", { type: "task_started", turn_id: "t1" }),
    message(1, "i1", "直して"),
    row(2, "turn_context", { model: "gpt-5.5" }),
    message(3, "i2", "/compact"),
    message(4, "i3", "<heartbeat>x</heartbeat>"),
    row(5, "event_msg", {
      type: "token_count",
      info: {
        last_token_usage: { input_tokens: 100, cached_input_tokens: 40, output_tokens: 7, total_tokens: 107 },
        total_token_usage: { input_tokens: 100, cached_input_tokens: 40, output_tokens: 7, total_tokens: 107 },
      },
    }),
    row(9, "event_msg", { type: "task_complete", turn_id: "t1" }),
  ]) {
    parser.add(JSON.stringify(entry));
  }
  return parser.finish();
}

describe("Codex", () => {
  it("人の入力、作業時間、使用量を読む", () => {
    const result = collectCodex([session("a")]);
    expect(result.prompts.map(({ model, untyped }) => [model, untyped])).toEqual([
      ["gpt-5.5", false],
      ["gpt-5.5", true],
    ]);
    expect(result.turns).toMatchObject([{ startedAt: START + 1000, endedAt: START + 9000 }]);
    expect(result.usage.map(({ record }) => record.totals)).toMatchObject([
      { uncachedInputTokens: 60, cachedInputTokens: 40, outputTokens: 7 },
    ]);
  });

  it("別の ID で写された同じ会話は1回にする", () => {
    const result = collectCodex([session("a"), session("b")]);
    expect([result.prompts.length, result.turns.length, result.usage.length]).toEqual([2, 1, 1]);
  });

  it("codex exec の文は数えず、作業時間と使用量は数える", () => {
    const result = collectCodex([session("a", { originator: "codex_exec", source: "exec" })]);
    expect([result.prompts.length, result.turns.length, result.usage.length]).toEqual([0, 1, 1]);
  });

  it.each([
    [{ originator: "Codex Desktop", source: "vscode", threadSource: "user" }, "human"],
    [{ originator: "Codex Desktop", source: "vscode", threadSource: "automation" }, "automation"],
    [{ originator: "Claude Code", source: "vscode", threadSource: null }, "agentCreated"],
    [{ originator: "Codex Desktop", source: { subagent: "review" }, threadSource: null }, "subagent"],
  ] as const)("%o は %s", (meta, kind) => {
    expect(classifyCodexSession(meta)).toBe(kind);
  });

  it.each([
    ["Automation: 朝の確認\nAutomation ID: a1\n見て", "automation"],
    ["Review the current code changes (staged, unstaged, and untracked files)", "command"],
    ["[$push](/skills/push/SKILL.md) ", "command"],
    ["[$imagegen](/skills/imagegen/SKILL.md) バナーを作って", "human"],
    ["Automation: を直して", "human"],
  ] as const)("人のスレッドにある %j は %s", (text, kind) => {
    expect(classifyCodexText(text, "human")).toBe(kind);
  });
});
