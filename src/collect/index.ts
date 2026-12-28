import { join } from "node:path";
import { collectAntigravity } from "./antigravity.ts";
import { collectClaude, readTypedHistory } from "./claude/collect.ts";
import type { ClaudeFile } from "./claude/parse.ts";
import { collectCodex } from "./codex/collect.ts";
import type { CodexFile } from "./codex/parse.ts";
import { collectCursor } from "./cursor.ts";
import { collectGrok } from "./grok.ts";
import { collectOpenCode } from "./opencode.ts";
import { readSpecterRegistry } from "./registry.ts";
import { listHistoryFiles, scanFiles } from "./scan.ts";
import { collectT3, NO_T3, withoutSessions, type T3Collected } from "./t3.ts";
import type { Collected } from "./types.ts";
import { UserError } from "../userError.ts";

export interface CollectOptions {
  readonly home: string;
  readonly workDirectory: string;
  readonly log: (message: string) => void;
}

export interface Everything {
  readonly sources: Readonly<Record<string, Collected>>;
  readonly t3: T3Collected;
  readonly skipped: ReadonlyArray<string>;
}

const NOTHING: Collected = { prompts: [], settled: [], turns: [], tasks: [], usage: [], counts: {} };

export async function collectEverything({ home, workDirectory, log }: CollectOptions): Promise<Everything> {
  const cache = join(workDirectory, "scan.sqlite");
  const claudeHome = process.env["CLAUDE_CONFIG_DIR"] ?? join(home, ".claude");
  const codexHome = process.env["CODEX_HOME"] ?? join(home, ".codex");
  const read = async <T>(roots: ReadonlyArray<string>, format: "claude" | "codex") => {
    const files = listHistoryFiles(roots);
    const { results, failed } = await scanFiles<T>(files, format, cache, () => {});
    log(`${format}: ${files.length} files, ${(files.reduce((sum, { size }) => sum + size, 0) / 1e9).toFixed(1)}GB`);
    if (failed.length > 0) {
      throw new UserError(`${format}: could not read ${failed.length} files. First: ${failed[0]!.path}: ${failed[0]!.error}`);
    }
    return files.map(({ path }) => results.get(path)!);
  };
  const claudeFiles = await read<ClaudeFile>([join(home, ".claude/projects"), join(claudeHome, "projects")], "claude");
  const codexFiles = await read<CodexFile>(
    [join(codexHome, "sessions"), join(codexHome, "archived_sessions")],
    "codex",
  );
  const skipped: string[] = [];
  const optional = async <T>(name: string, fallback: T, collect: () => T | Promise<T>): Promise<T> => {
    try {
      return await collect();
    } catch (error) {
      skipped.push(name);
      log(`Skipped ${name}, its history could not be read: ${String(error)}`);
      return fallback;
    }
  };
  const t3 = await optional("T3 Code", NO_T3, () => collectT3(home, workDirectory));
  const outside: Record<string, Collected> = {
    "Claude Code": collectClaude(
      claudeFiles,
      readTypedHistory(join(home, ".claude/history.jsonl")),
      readSpecterRegistry(join(home, ".specter/agents.json")),
    ),
    Codex: collectCodex(codexFiles),
    Cursor: await optional("Cursor", NOTHING, () => collectCursor(home, workDirectory)),
    "Grok Build": await optional("Grok Build", NOTHING, () => collectGrok(home)),
    Antigravity: await optional("Antigravity", NOTHING, () => collectAntigravity(home, workDirectory)),
    opencode: await optional("opencode", NOTHING, () => collectOpenCode(home, workDirectory)),
  };
  return {
    sources: {
      ...Object.fromEntries(
        Object.entries(outside).map(([name, source]) => [name, withoutSessions(source, t3.nativeSessions)]),
      ),
      "T3 Code": t3,
    },
    t3,
    skipped,
  };
}
