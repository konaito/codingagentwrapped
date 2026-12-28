import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { launchBrowser } from "../src/render/story.ts";

const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const DAY = 86_400_000;
const IN_YEAR = Date.parse("2026-11-20T01:00:00Z");
const AFTER_YEAR = Date.parse("2026-12-24T01:00:00Z");
const RATES = {
  fetchedAt: new Date().toISOString(),
  document: Object.fromEntries(
    [["claude-opus-5-5", "anthropic"], ["gpt-6.1-sol", "openai"]].map(([model, litellm_provider]) => [
      model,
      { litellm_provider, input_cost_per_token: 0.000005, output_cost_per_token: 0.000025 },
    ]),
  ),
};
const iso = (at: number) => new Date(at).toISOString();

const claudeSession = (session: string, from: number) =>
  Array.from({ length: 5 }, (_, index) => {
    const at = from + index * 1_800_000;
    return [
      {
        type: "user", uuid: `${session}-u${index}`, sessionId: session, cwd: "/work/demo", entrypoint: "cli",
        promptSource: "typed", timestamp: iso(at), message: { role: "user", content: `demo ${index}` },
      },
      {
        type: "assistant", uuid: `${session}-a${index}`, sessionId: session, requestId: `${session}-r${index}`,
        timestamp: iso(at + 600_000),
        message: {
          id: `${session}-m${index}`, model: "claude-opus-5-5", stop_reason: "end_turn", content: [{ type: "text" }],
          usage: { input_tokens: 2000, output_tokens: 30_000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
        },
      },
    ];
  }).flat();

const codexSession = (session: string, from: number) => [
  { timestamp: iso(from), type: "session_meta", payload: { id: session, originator: "codex-tui", source: "cli" } },
  ...Array.from({ length: 5 }, (_, index) => {
    const at = from + index * 1_800_000;
    const turn = `${session}-t${index}`;
    const usage = { input_tokens: 9000, cached_input_tokens: 0, output_tokens: 30_000, total_tokens: 39_000 };
    const total = Object.fromEntries(Object.entries(usage).map(([name, count]) => [name, count * (index + 1)]));
    return [
      { timestamp: iso(at), type: "event_msg", payload: { type: "task_started", turn_id: turn } },
      { timestamp: iso(at), type: "turn_context", payload: { model: "gpt-6.1-sol" } },
      {
        timestamp: iso(at + 1), type: "event_msg",
        payload: { type: "item_completed", turn_id: turn, item: { type: "UserMessage", id: `i${index}`, content: [{ type: "text", text: `demo ${index}` }] } },
      },
      { timestamp: iso(at + 599_000), type: "event_msg", payload: { type: "token_count", info: { last_token_usage: usage, total_token_usage: total } } },
      { timestamp: iso(at + 600_000), type: "event_msg", payload: { type: "task_complete", turn_id: turn } },
    ];
  }).flat(),
];

let root: string;
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "codingagentwrapped-cli-"));
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

function makeHome(name: string, files: Readonly<Record<string, string>>) {
  const home = join(root, name);
  const out = join(home, "out");
  for (const [path, text] of Object.entries({ ...files, "out/cache/rates.json": JSON.stringify(RATES) })) {
    mkdirSync(dirname(join(home, path)), { recursive: true });
    writeFileSync(join(home, path), text);
  }
  const { CLAUDE_CONFIG_DIR: _, CODEX_HOME: __, ...env } = process.env;
  const run = (...args: ReadonlyArray<string>) =>
    new Promise<{ code: number | null; output: string }>((resolve) => {
      const child = spawn("bun", [CLI, "--out", out, "--locale", "en", ...args], { env: { ...env, HOME: home } });
      let output = "";
      child.stdout.on("data", (chunk) => (output += chunk));
      child.stderr.on("data", (chunk) => (output += chunk));
      child.on("close", (code) => resolve({ code, output }));
    });
  return { out, run };
}

const lines = (rows: ReadonlyArray<object>) => rows.map((row) => `${JSON.stringify(row)}\n`).join("");
const sessions = (path: string, make: (session: string, from: number) => ReadonlyArray<object>, from = IN_YEAR) =>
  Object.fromEntries(
    Array.from({ length: 12 }, (_, day) => [`${path}/s${day}.jsonl`, lines(make(`s${day}`, from + day * DAY))]),
  );

describe.concurrent("ほかの人の環境", () => {
  it.each([
    ["Claude Code", ".claude/projects/-work-demo", claudeSession],
    ["Codex", ".codex/sessions/2026/11/20", codexSession],
  ] as const)("%s の履歴だけで画像が出る", { timeout: 60_000 }, async (tool, path, make) => {
    const { out, run } = makeHome(tool, sessions(path, make));
    const { code, output } = await run();
    expect(output).toContain(`${tool} 60`);
    expect(code, output).toBe(0);
    const images = readdirSync(join(out, "wrapped/en"));
    expect(images).toContain("card-landscape-dark.png");
    expect(images.filter((name) => name.startsWith("slide-")).length).toBeGreaterThan(4);
  });

  it.each([
    ["履歴が何も無い", {}],
    ["履歴が全部期間の外にある", sessions(".claude/projects/-work-demo", claudeSession, AFTER_YEAR)],
  ] as const)("%sときは、理由を書いて終わる", { timeout: 60_000 }, async (name, files) => {
    const { code, output } = await makeHome(name, files).run();
    expect(output).toContain("error: No prompts found between 2026-01-01");
    expect(output).not.toMatch(/\bat .+:\d+:\d+/u);
    expect(code).toBe(1);
  });

  it("読めない SQLite の履歴は、名前を出して飛ばす", { timeout: 60_000 }, async () => {
    const { code, output } = await makeHome("broken", {
      ...sessions(".claude/projects/-work-demo", claudeSession),
      ".local/share/opencode/opencode.db": "not a database, only text that fills the first page",
    }).run("--no-images");
    expect(output).toContain("Skipped opencode");
    expect(code, output).toBe(0);
  });

  it("ブラウザが無いときは、入れ方を書いて断る", async () => {
    await expect(launchBrowser([{ executablePath: join(root, "no-browser") }])).rejects.toThrow(
      /No browser to draw the images with[\s\S]*Google Chrome/u,
    );
  });
});
