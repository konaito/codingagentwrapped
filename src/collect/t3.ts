import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { WRAPPED_FROM, WRAPPED_UNTIL } from "@t3tools/shared/wrappedEveryone";
import { copySqlite } from "./sqliteCopy.ts";
import type { Collected, Driver } from "./types.ts";

interface PromptRow {
  readonly messageId: string;
  readonly threadId: string;
  readonly sentAt: string;
  readonly source: string | null;
  readonly firstCharacter: string | null;
  readonly runId: string | null;
  readonly driver: string | null;
  readonly model: string | null;
}

interface TurnRow {
  readonly id: string;
  readonly threadId: string;
  readonly startedAt: string | null;
  readonly endedAt: string;
}

interface TaskRow {
  readonly threadId: string;
  readonly endedAt: string;
  readonly fromDriver: string | null;
  readonly fromModel: string | null;
  readonly toDriver: string | null;
  readonly toModel: string | null;
}

export interface T3Collected extends Collected {
  /** T3 Code が動かした元のセッション。元の履歴の側からは除く。 */
  readonly nativeSessions: ReadonlySet<string>;
}

export const NO_T3: T3Collected = {
  prompts: [],
  settled: [],
  turns: [],
  tasks: [],
  usage: [],
  counts: {},
  nativeSessions: new Set(),
};

/** 問い合わせは本家の `WrappedService.ts` と `UsageService.ts` の `readT3Sessions` から写した。 */
export function collectT3(home: string, workDirectory: string): T3Collected {
  const path = join(home, ".t3/userdata/statev2.sqlite");
  if (!existsSync(path)) return NO_T3;
  const db = new Database(copySqlite(path, join(workDirectory, "t3")), { readonly: true });
  const window = { $from: WRAPPED_FROM, $until: WRAPPED_UNTIL };
  const prompts = db
    .query<PromptRow, typeof window>(
      `SELECT
        message.message_id AS "messageId",
        message.thread_id AS "threadId",
        message.created_at AS "sentAt",
        json_extract(message.payload_json, '$.creationSource') AS "source",
        substr(ltrim(json_extract(message.payload_json, '$.text')), 1, 1) AS "firstCharacter",
        run.run_id AS "runId",
        COALESCE(run.provider, thread.default_provider) AS "driver",
        json_extract(COALESCE(run.payload_json, thread.payload_json), '$.modelSelection.model') AS "model"
      FROM orchestration_v2_projection_messages AS message
      JOIN orchestration_v2_projection_threads AS thread ON thread.thread_id = message.thread_id
      LEFT JOIN orchestration_v2_projection_runs AS run ON run.run_id = message.run_id
      WHERE message.role = 'user'
        AND message.created_at >= $from
        AND message.created_at < $until
        AND json_extract(message.payload_json, '$.createdBy') = 'user'
        AND json_extract(message.payload_json, '$.scheduledTaskId') IS NULL
        AND NOT (
          run.run_id IS NULL
          AND (message.thread_id LIKE 'import:%' OR message.thread_id LIKE 'thread:import:%')
        )`,
    )
    .all(window);
  const settled = db
    .query<{ threadId: string; settledAt: string }, typeof window>(
      `SELECT thread_id AS "threadId", json_extract(payload_json, '$.settledAt') AS "settledAt"
      FROM orchestration_v2_projection_threads
      WHERE json_extract(payload_json, '$.settledAt') >= $from
        AND json_extract(payload_json, '$.settledAt') < $until`,
    )
    .all(window);
  const turns = db
    .query<TurnRow, typeof window>(
      `SELECT turn.provider_turn_id AS "id", turn.thread_id AS "threadId",
        turn.started_at AS "startedAt", turn.completed_at AS "endedAt"
      FROM orchestration_v2_projection_provider_turns AS turn
      JOIN orchestration_v2_projection_threads AS thread ON thread.thread_id = turn.thread_id
      WHERE thread.deleted_at IS NULL AND turn.completed_at >= $from AND turn.completed_at < $until`,
    )
    .all(window);
  const tasks = db
    .query<TaskRow, typeof window>(
      `SELECT task.thread_id AS "threadId", task.completed_at AS "endedAt", run.provider AS "fromDriver",
        json_extract(run.payload_json, '$.modelSelection.model') AS "fromModel",
        task.driver AS "toDriver", json_extract(task.payload_json, '$.model') AS "toModel"
      FROM orchestration_v2_projection_subagents AS task
      LEFT JOIN orchestration_v2_projection_runs AS run ON run.run_id = task.run_id
      WHERE task.origin = 'app_owned' AND task.completed_at >= $from AND task.completed_at < $until`,
    )
    .all(window);
  const native = db
    .query<{ sessionId: string }, []>(
      `SELECT json_extract(payload_json, '$.nativeThreadRef.nativeId') AS "sessionId"
      FROM orchestration_v2_projection_provider_threads
      WHERE json_extract(payload_json, '$.nativeThreadRef.nativeId') IS NOT NULL
        AND COALESCE(thread_id, '') NOT LIKE 'import:%' AND COALESCE(thread_id, '') NOT LIKE 'thread:import:%'
      UNION
      SELECT json_extract(payload_json, '$.nativeConversationHeadRef.nativeId')
      FROM orchestration_v2_projection_provider_threads
      WHERE json_extract(payload_json, '$.nativeConversationHeadRef.nativeId') IS NOT NULL
        AND COALESCE(thread_id, '') NOT LIKE 'import:%' AND COALESCE(thread_id, '') NOT LIKE 'thread:import:%'
      UNION
      SELECT json_extract(payload_json, '$.nativeThreadId')
      FROM orchestration_v2_projection_run_attempts
      WHERE json_extract(payload_json, '$.nativeThreadId') IS NOT NULL`,
    )
    .all();
  db.close();
  const isTyped = (row: PromptRow) =>
    row.firstCharacter !== "/" &&
    !row.messageId.startsWith("async-answer:") &&
    (row.source !== "server" || row.runId === null);
  return {
    prompts: prompts.map((row) => ({
      id: row.messageId,
      thread: row.threadId,
      at: Date.parse(row.sentAt),
      driver: row.driver as Driver,
      model: row.runId === null ? null : row.model,
      untyped: !isTyped(row),
      ...(row.source === "mobile" ? { phone: true as const } : {}),
    })),
    settled: settled.map((row) => ({ thread: row.threadId, at: Date.parse(row.settledAt) })),
    turns: turns.flatMap((row) =>
      row.startedAt === null
        ? []
        : [{ id: row.id, thread: row.threadId, startedAt: Date.parse(row.startedAt), endedAt: Date.parse(row.endedAt) }],
    ),
    tasks: tasks.map((row) => ({
      thread: row.threadId,
      at: Date.parse(row.endedAt),
      from: { driver: row.fromDriver as Driver, model: row.fromModel },
      to: { driver: row.toDriver as Driver, model: row.toModel },
    })),
    usage: [],
    counts: {
      human: prompts.filter(isTyped).length,
      command: prompts.filter((row) => !isTyped(row)).length,
      nativeSessions: native.length,
    },
    nativeSessions: new Set(native.map(({ sessionId }) => sessionId)),
  };
}

export function withoutSessions(collected: Collected, sessions: ReadonlySet<string>): Collected {
  if (sessions.size === 0) return collected;
  return {
    ...collected,
    prompts: collected.prompts.filter(({ thread }) => !sessions.has(thread)),
    turns: collected.turns.filter(({ thread }) => !sessions.has(thread)),
    tasks: collected.tasks.filter(({ thread }) => !sessions.has(thread)),
  };
}
