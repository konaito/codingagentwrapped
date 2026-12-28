import { ClaudeFileParser } from "./claude/parse.ts";
import { CodexFileParser } from "./codex/parse.ts";
import { readLines } from "./readLines.ts";

declare const self: Worker;

export interface ScanJob {
  readonly path: string;
  readonly format: "claude" | "codex";
}

self.onmessage = async ({ data }: MessageEvent<ScanJob>) => {
  try {
    const parser =
      data.format === "claude"
        ? new ClaudeFileParser(data.path.includes("/subagents/"))
        : new CodexFileParser();
    const wants = data.format === "claude" ? ClaudeFileParser.wants : CodexFileParser.wants;
    await readLines(data.path, wants, (line) => parser.add(line));
    self.postMessage({ path: data.path, json: JSON.stringify(parser.finish()) });
  } catch (error) {
    self.postMessage({ path: data.path, error: String(error) });
  }
};
