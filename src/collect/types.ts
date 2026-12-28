import type { UsageRecord } from "@t3tools/provider-core/server/usage";

export type Driver =
  | "claudeAgent"
  | "codex"
  | "grok"
  | "cursor"
  | "opencode"
  | "antigravity";

export interface CollectedPrompt {
  readonly id: string;
  readonly thread: string;
  readonly at: number;
  readonly driver: Driver;
  readonly model: string | null;
  readonly untyped: boolean;
  readonly phone?: true;
}

export interface CollectedTurn {
  readonly id: string;
  readonly thread: string;
  readonly startedAt: number;
  readonly endedAt: number;
}

export interface CollectedTask {
  readonly thread: string;
  readonly at: number;
  readonly from: { readonly driver: Driver; readonly model: string | null };
  readonly to: { readonly driver: Driver; readonly model: string | null };
}

export interface CollectedUsage {
  readonly driver: Driver;
  readonly thread: string;
  readonly record: UsageRecord;
}

export interface Collected {
  readonly prompts: ReadonlyArray<CollectedPrompt>;
  readonly settled: ReadonlyArray<{ readonly thread: string; readonly at: number }>;
  readonly turns: ReadonlyArray<CollectedTurn>;
  readonly tasks: ReadonlyArray<CollectedTask>;
  readonly usage: ReadonlyArray<CollectedUsage>;
  /** 件数の内訳。除いた行も理由ごとに数える。 */
  readonly counts: Readonly<Record<string, number>>;
}
