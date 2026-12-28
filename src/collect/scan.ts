import { Database } from "bun:sqlite";
import { mkdirSync, readdirSync, realpathSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ScanJob } from "./scanWorker.ts";

const PARSER_VERSION = 5;
const WORKERS = 8;

export interface HistoryFile {
  readonly path: string;
  readonly size: number;
  readonly mtimeMs: number;
}

export function listHistoryFiles(roots: ReadonlyArray<string>): ReadonlyArray<HistoryFile> {
  const seen = new Set<string>();
  const files: HistoryFile[] = [];
  const walk = (dir: string) => {
    if (seen.has(dir)) return;
    seen.add(dir);
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isSymbolicLink()) {
        const target = realpathOrNull(path);
        if (target && statSync(target).isDirectory()) walk(target);
      } else if (/\.jsonl(?:\.zst)?$/u.test(entry.name)) {
        const { size, mtimeMs } = statSync(path);
        files.push({ path, size, mtimeMs });
      }
    }
  };
  for (const root of roots) {
    const target = realpathOrNull(root);
    if (target) walk(target);
  }
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

function realpathOrNull(path: string): string | null {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
}

export interface ScanResult<T> {
  readonly results: ReadonlyMap<string, T>;
  readonly failed: ReadonlyArray<{ readonly path: string; readonly error: string }>;
}

export async function scanFiles<T>(
  files: ReadonlyArray<HistoryFile>,
  format: ScanJob["format"],
  cachePath: string,
  onProgress: (done: number, total: number) => void,
): Promise<ScanResult<T>> {
  mkdirSync(dirname(cachePath), { recursive: true });
  const db = new Database(cachePath, { create: true });
  db.run("PRAGMA journal_mode = WAL");
  db.run(
    "CREATE TABLE IF NOT EXISTS files (path TEXT PRIMARY KEY, stamp TEXT NOT NULL, json TEXT NOT NULL)",
  );
  const read = db.query<{ stamp: string; json: string }, [string]>(
    "SELECT stamp, json FROM files WHERE path = ?",
  );
  const write = db.query("INSERT OR REPLACE INTO files VALUES (?, ?, ?)");
  const results = new Map<string, T>();
  const failed: Array<{ path: string; error: string }> = [];
  const stampOf = (file: HistoryFile) => `${PARSER_VERSION}:${file.size}:${file.mtimeMs}`;
  const pending: HistoryFile[] = [];
  for (const file of files) {
    const held = read.get(file.path);
    if (held?.stamp === stampOf(file)) results.set(file.path, JSON.parse(held.json) as T);
    else pending.push(file);
  }
  pending.sort((a, b) => b.size - a.size);
  let next = 0;
  let done = 0;
  await Promise.all(
    Array.from({ length: Math.min(WORKERS, pending.length) }, () => {
      const worker = new Worker(new URL("./scanWorker.ts", import.meta.url).href);
      return new Promise<void>((resolve, reject) => {
        let current: HistoryFile | undefined;
        const advance = () => {
          current = pending[next++];
          if (!current) {
            worker.terminate();
            resolve();
            return;
          }
          worker.postMessage({ path: current.path, format } satisfies ScanJob);
        };
        worker.onerror = (event) => reject(new Error(`${current?.path}: ${event.message}`));
        worker.onmessage = ({ data }: MessageEvent<{ path: string; json?: string; error?: string }>) => {
          if (data.json === undefined) failed.push({ path: data.path, error: data.error ?? "" });
          else {
            write.run(data.path, stampOf(current!), data.json);
            results.set(data.path, JSON.parse(data.json) as T);
          }
          onProgress(++done, pending.length);
          advance();
        };
        advance();
      });
    }),
  );
  db.close();
  return { results, failed };
}
