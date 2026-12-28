import { describe, expect, it } from "vitest";
import { collectClaude, type TypedEntry } from "../src/collect/claude/collect.ts";
import { ClaudeFileParser } from "../src/collect/claude/parse.ts";
import { makeRegistry } from "../src/collect/registry.ts";

const START = Date.parse("2026-12-01T00:00:00Z");
const at = (seconds: number) => new Date(START + seconds * 1000).toISOString();

const user = (uuid: string, seconds: number, content: unknown, extra: object = {}) => ({
  type: "user",
  uuid,
  sessionId: "s1",
  cwd: "/work/app",
  entrypoint: "cli",
  promptSource: "typed",
  timestamp: at(seconds),
  message: { role: "user", content },
  ...extra,
});

const assistant = (id: string, seconds: number, stop: string | null, extra: object = {}, output = 10) => ({
  type: "assistant",
  uuid: `${id}-${seconds}`,
  sessionId: "s1",
  requestId: `req-${id}`,
  timestamp: at(seconds),
  message: {
    id,
    model: "claude-opus-5-5",
    stop_reason: stop,
    content: [{ type: stop === "tool_use" ? "tool_use" : "text" }],
    usage: { input_tokens: 5, output_tokens: output, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
  },
  ...extra,
});

function parse(rows: ReadonlyArray<object>, isSidechain = false) {
  const parser = new ClaudeFileParser(isSidechain);
  for (const row of rows) parser.add(JSON.stringify(row));
  return parser.finish();
}

const collect = (
  files: ReadonlyArray<ReturnType<typeof parse>>,
  typed: Record<string, ReadonlyArray<TypedEntry>> | null = null,
  registry = makeRegistry([]),
) => collectClaude(files, typed && new Map(Object.entries(typed)), registry);

describe("Claude Code のプロンプト", () => {
  it("人が打った行だけを数え、直後のモデルを付ける", () => {
    const { prompts } = collect([
      parse([
        user("u1", 0, "直して"),
        assistant("m1", 5, "tool_use"),
        user("r1", 6, [{ type: "tool_result", content: "ok" }]),
        assistant("m2", 9, "end_turn"),
        user("u2", 20, "<task-notification>x</task-notification>", { promptSource: null }),
        user("u3", 21, "Another Claude session sent a message", { promptSource: null }),
        user("u4", 22, "続けて", { isMeta: true }),
        user("u5", 23, "from agent:host/00000001/specter via host\n作って"),
        user("u9", 23.5, "from ccn:host/00000002 via host\n\n[ccn] 子のターンが終わった"),
        user("u11", 23.7, '<pasted_content id="1a2b">\nfrom agent:host/00000003/lead via host\n作って'),
        user("u10", 23.6, "[Image: source: /work/app/a.png]"),
        user("u6", 24, "要約", { isCompactSummary: true }),
        user("u7", 25, "分類して", { entrypoint: "sdk-cli" }),
        user("u8", 26, "試す", { cwd: "/private/tmp/try" }),
      ]),
    ]);
    expect(prompts).toMatchObject([{ id: "u1", model: "claude-opus-5-5", untyped: false }]);
  });

  it("スラッシュコマンドは本家と同じく打鍵でない扱いにする", () => {
    const { prompts } = collect([
      parse([
        user("u1", 0, "<command-name>/clear</command-name>"),
        user("u2", 5, "from local via host\n/compact"),
        user("u3", 9, "from local via host\n進めて"),
      ]),
    ]);
    expect(prompts.map(({ id, untyped }) => [id, untyped])).toEqual([
      ["u1", true],
      ["u2", true],
      ["u3", false],
    ]);
  });

  it("作業中に送った文を、送った時刻で数える", () => {
    const { prompts } = collect([
      parse([
        user("u1", 0, "始めて"),
        {
          type: "attachment",
          uuid: "a1",
          sessionId: "s1",
          cwd: "/work/app",
          entrypoint: "cli",
          timestamp: at(60),
          attachment: {
            type: "queued_command",
            commandMode: "prompt",
            prompt: "あとこれも",
            origin: { kind: "human" },
            source_uuid: "q1",
            timestamp: at(30),
          },
        },
      ]),
    ]);
    expect(prompts).toMatchObject([{ id: "u1" }, { id: "q1", at: START + 30_000 }]);
  });

  it("再開で写された同じ行は1回にする", () => {
    const file = parse([user("u1", 0, "直して"), assistant("m1", 5, "end_turn")]);
    const result = collect([file, file]);
    expect(result.prompts).toHaveLength(1);
    expect(result.turns).toHaveLength(1);
    expect(result.usage).toHaveLength(1);
  });

  it("印の無い古い行は、打鍵の履歴にあるものだけを数える", () => {
    const old = { promptSource: undefined, entrypoint: undefined };
    const result = collect([parse([user("u1", 0, "直して", old), user("u2", 60, "自動の文", old)])], {
      s1: [{ at: START, text: "直して", project: "/work/app" }],
    });
    expect(result.prompts.map(({ id }) => id)).toEqual(["u1"]);
    expect(result.counts["notInTypedHistory"]).toBe(1);
  });

  it("会話の記録が消えたセッションは、打鍵の履歴からモデルなしで足す", () => {
    const { prompts } = collect([], { gone: [{ at: START, text: "昔の依頼", project: "/work/app" }] });
    expect(prompts).toMatchObject([{ thread: "gone", model: null, untyped: false }]);
  });

  it("ほかのエージェントが立てた子の最初の文は数えず、仕事の受け渡しとして数える", () => {
    const parent = parse([user("p1", 0, "頼む", { sessionId: "p" }), assistant("m0", 2, "end_turn", { sessionId: "p" })]);
    const child = parse([user("u1", 3, "任せる仕事"), assistant("m1", 9, "end_turn"), user("u2", 20, "人の追加")]);
    const registry = makeRegistry([{ session: "s1", parent: "p", createdAt: START + 3000 }]);
    const result = collect([parent, child], null, registry);
    expect(result.prompts.map(({ id }) => id)).toEqual(["p1", "u2"]);
    expect(result.tasks).toEqual([
      {
        thread: "p",
        at: START + 9000,
        from: { driver: "claudeAgent", model: "claude-opus-5-5" },
        to: { driver: "claudeAgent", model: "claude-opus-5-5" },
      },
    ]);
  });
});

describe("Claude Code の作業時間と使用量", () => {
  it("依頼から end_turn までを1回とし、中断は最後の動きで閉じる", () => {
    const { turns } = parse([
      user("u1", 0, "直して"),
      assistant("m1", 30, "end_turn"),
      user("u2", 100, "次"),
      assistant("m2", 110, "tool_use"),
      user("u3", 5000, "やっぱりこっち"),
      assistant("m3", 5010, "end_turn"),
    ]);
    expect(turns.map(({ startedAt, endedAt }) => [startedAt - START, endedAt - START])).toEqual([
      [0, 30_000],
      [100_000, 110_000],
      [5_000_000, 5_010_000],
    ]);
  });

  it("途中経過で何度も書かれた使用量は、各欄の最大で1回にする", () => {
    const { usage } = parse([assistant("m1", 1, null, {}, 3), assistant("m1", 2, "end_turn", {}, 40)]);
    expect(usage.map(({ totals }) => totals.outputTokens)).toEqual([40]);
  });

  it("subagent は使用量だけを数える", () => {
    const file = parse([user("u1", 0, "調べて"), assistant("m1", 5, "end_turn")], true);
    expect(file).toMatchObject({ rows: [], turns: [] });
    expect(file.usage).toHaveLength(1);
  });
});
