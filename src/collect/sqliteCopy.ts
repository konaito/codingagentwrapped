import { Database } from "bun:sqlite";
import { constants, copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { basename, join } from "node:path";

/** 原本には触らず、複製のほうで WAL を畳んでから読む。 */
export function copySqlite(path: string, directory: string): string {
  mkdirSync(directory, { recursive: true });
  const target = join(directory, basename(path));
  for (const suffix of ["", "-wal", "-shm"]) rmSync(target + suffix, { force: true });
  for (const suffix of ["", "-wal"]) {
    if (existsSync(path + suffix)) copyFileSync(path + suffix, target + suffix, constants.COPYFILE_FICLONE);
  }
  const db = new Database(target);
  db.run("PRAGMA journal_mode = DELETE");
  db.close();
  return target;
}
