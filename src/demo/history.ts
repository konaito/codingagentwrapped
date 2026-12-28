import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { EnvironmentMachineKind } from "@t3tools/contracts/environment";
import {
  USAGE_CONTRACT_VERSION,
  type UsageBucket,
  UsageDay,
  type UsageProviderKind,
  type UsageSummary,
} from "@t3tools/contracts/usage";
import type { WrappedFamily, WrappedHistory, WrappedModel } from "@t3tools/contracts/wrapped";
import { type WrappedMachineSource, wrappedMachines } from "@t3tools/shared/wrappedMachines";
import { buildWrappedReport, type WrappedReport } from "@t3tools/shared/wrappedReport";

export const DEMO_TIME_ZONE = "Asia/Tokyo";

const SEED = 20261228;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const localMidnight = (day: string) => Date.parse(`${day}T00:00:00+09:00`);
const FIRST_DAY = localMidnight("2026-04-07");
const LAST_DAY = localMidnight("2026-12-20");
const TURNS_FROM = Date.parse("2026-11-22T00:00:00Z");
const SPEND_FROM = Date.parse("2026-10-01T00:00:00Z");
const LONG_THREAD = { from: localMidnight("2026-12-03"), days: 11, prompts: 19 };
const NIGHT_SHIFTS = [
  { day: "2026-11-27", lanes: 7 },
  { day: "2026-12-04", lanes: 9 },
  { day: "2026-12-10", lanes: 24 },
  { day: "2026-12-16", lanes: 8 },
].map(({ day, lanes }) => ({ day: localMidnight(day), lanes }));
const BUSIEST_DAY = localMidnight("2026-12-12");

const HOUR_WEIGHTS = [5, 2, 0, 0, 0, 0, 0, 1, 3, 7, 11, 12, 6, 9, 14, 16, 13, 9, 6, 5, 8, 12, 13, 9];

type Driver = "claudeAgent" | "codex" | "antigravity" | "cursor";
const PROVIDER: Readonly<Record<Driver, UsageProviderKind>> = {
  claudeAgent: "claude",
  codex: "codex",
  antigravity: "antigravity",
  cursor: "cursor",
};

interface DemoModel extends WrappedModel {
  readonly driver: Driver;
  readonly usd: number;
  readonly from: string;
}

const model = (name: string, family: WrappedFamily, driver: Driver, usd: number, from = "2026-01-01T00"): DemoModel => ({
  name,
  family,
  driver,
  usd,
  from: `${from}:00:00Z`,
});

const MODELS = {
  opus5: model("Opus 5", "claude", "claudeAgent", 3.25),
  sonnet5: model("Sonnet 5", "claude", "claudeAgent", 1.25),
  gpt5: model("GPT-5.3 Codex", "codex", "codex", 1.5),
  gemini3: model("Gemini 3.8 Flash", "gemini", "antigravity", 0.5),
  grok: model("Grok Build", "cursor", "cursor", 0.75),
  opus55: model("Opus 5.5", "claude", "claudeAgent", 4.75, "2026-09-22T19"),
  sol61: model("GPT-6.1 Sol", "codex", "codex", 2.25, "2026-09-30T02"),
  haiku55: model("Haiku 5.5", "claude", "claudeAgent", 0.5, "2026-10-09T01"),
  fable52: model("Fable 5.2", "claude", "claudeAgent", 7.75, "2026-11-10T01"),
  astra63: model("GPT-6.3 Astra", "codex", "codex", 4, "2026-12-12T03"),
} as const;
type ModelKey = keyof typeof MODELS;
const MODEL_KEYS = Object.keys(MODELS) as ReadonlyArray<ModelKey>;

const MIX: ReadonlyArray<readonly [until: string, mix: Partial<Record<ModelKey, number>>]> = [
  ["2026-06-01", { opus5: 6, sonnet5: 4, gpt5: 2, gemini3: 2 }],
  ["2026-08-01", { gpt5: 9, opus5: 4, gemini3: 2, grok: 1 }],
  ["2026-09-22", { opus5: 7, gpt5: 5, sonnet5: 2, gemini3: 1, grok: 1 }],
  ["2026-10-20", { opus55: 5, sol61: 9, haiku55: 1, gemini3: 1 }],
  ["2026-11-10", { opus55: 11, sol61: 5, haiku55: 2, grok: 1 }],
  ["2026-12-31", { opus55: 9, fable52: 5, sol61: 4, astra63: 4, haiku55: 2, gemini3: 1 }],
];

const HANDOFFS: ReadonlyArray<readonly [ModelKey, ModelKey, number]> = [
  ["fable52", "opus55", 1180],
  ["fable52", "haiku55", 420],
  ["opus55", "haiku55", 640],
  ["opus55", "sol61", 310],
  ["sol61", "astra63", 150],
  ["sol61", "haiku55", 130],
];

interface DemoMachine {
  readonly id: string;
  readonly label: string;
  readonly kind: EnvironmentMachineKind;
  readonly weight: number;
  readonly inT3: number;
}

const MACHINES: ReadonlyArray<DemoMachine> = [
  { id: "demo-studio", label: "Studio", kind: "mac-studio", weight: 11, inT3: 0.35 },
  { id: "demo-laptop", label: "Laptop", kind: "laptop", weight: 6, inT3: 0.6 },
  { id: "demo-server", label: "Build server", kind: "server", weight: 3, inT3: 0.1 },
];

function random(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

interface DemoPrompt {
  readonly thread: string;
  readonly at: number;
  readonly model: ModelKey;
  readonly machine: number;
  readonly phone: boolean;
  readonly inT3: boolean;
}

interface DemoYear {
  readonly prompts: ReadonlyArray<DemoPrompt>;
  readonly turns: ReadonlyArray<{ readonly thread: string; readonly machine: number; readonly from: number; readonly to: number }>;
  readonly tasks: ReadonlyArray<{ readonly thread: string; readonly machine: number; readonly at: number; readonly from: ModelKey; readonly to: ModelKey }>;
}

function demoYear(): DemoYear {
  const next = random(SEED);
  const between = (from: number, to: number) => from + next() * (to - from);
  const pick = <T>(entries: ReadonlyArray<readonly [T, number]>): T => {
    let left = next() * entries.reduce((sum, [, weight]) => sum + weight, 0);
    for (const [value, weight] of entries) {
      left -= weight;
      if (left < 0) return value;
    }
    return entries.at(-1)![0];
  };
  const modelAt = (at: number): ModelKey => {
    const [, mix] = MIX.find(([until]) => at < Date.parse(until))!;
    const usable = (Object.entries(mix) as Array<[ModelKey, number]>).filter(
      ([key]) => at >= Date.parse(MODELS[key].from),
    );
    return pick(usable);
  };

  const prompts: DemoPrompt[] = [];
  const turns: Array<DemoYear["turns"][number]> = [];
  for (let day = FIRST_DAY; day <= LAST_DAY; day += DAY) {
    const progress = (day - FIRST_DAY) / (LAST_DAY - FIRST_DAY);
    const weekday = new Date(day + 9 * HOUR).getUTCDay();
    const isWeekend = weekday === 0 || weekday === 6;
    const isBusiest = day === BUSIEST_DAY;
    if (day !== FIRST_DAY && !isBusiest && next() < (isWeekend ? 0.45 : 0.1)) continue;
    const usual = (7 + 46 * progress ** 1.6) * between(0.55, 1.45) * (isWeekend ? 0.7 : 1);
    const count = isBusiest ? 214 : Math.max(2, Math.round(usual));
    const threads = Array.from({ length: Math.max(1, Math.round(count / 9)) }, (_, index) => ({
      thread: `demo-${new Date(day).toISOString().slice(0, 10)}-${index}`,
      machine: pick(MACHINES.map(({ weight }, machine) => [machine, weight] as const)),
      mainModel: modelAt(day + 12 * HOUR),
    })).map((thread) => ({ ...thread, inT3: next() < MACHINES[thread.machine]!.inT3 }));
    for (let index = 0; index < count; index += 1) {
      const { mainModel, ...thread } = threads[Math.floor(next() * threads.length)]!;
      const hour = pick(HOUR_WEIGHTS.map((weight, at) => [at, weight] as const));
      const at = Math.round(day + (hour + next()) * HOUR);
      prompts.push({ ...thread, at, model: next() < 0.7 ? mainModel : modelAt(at), phone: next() < 0.04 });
    }
  }
  for (let index = 0; index < LONG_THREAD.days; index += 1) {
    const day = LONG_THREAD.from + index * DAY;
    const count = Math.round(LONG_THREAD.prompts * between(0.4, 1.7));
    for (let sent = 0; sent < count; sent += 1) {
      const at = Math.round(day + between(9.5, 23.5) * HOUR);
      prompts.push({ thread: "demo-long", at, model: "opus55", machine: 0, phone: false, inT3: true });
    }
  }

  const nights = NIGHT_SHIFTS.map(({ day, lanes }) => ({ from: day + 24.6 * HOUR, to: day + 33.2 * HOUR, lanes }));
  const awake = prompts
    .filter(({ at }) => !nights.some(({ from, to }) => at > from && at < to))
    .sort((a, b) => a.at - b.at);

  for (const { thread, machine, at } of awake) {
    if (at < TURNS_FROM) continue;
    turns.push({ thread, machine, from: at, to: Math.round(at + between(3, 34) * MINUTE) });
  }
  nights.forEach(({ from, to, lanes }, night) => {
    for (let lane = 0; lane < lanes; lane += 1) {
      let at = from - between(5, 40) * MINUTE;
      while (at < to - 25 * MINUTE) {
        const end = Math.min(at + between(35, 170) * MINUTE, to - between(2, 20) * MINUTE);
        turns.push({ thread: `demo-night-${night}-${lane % 11}`, machine: 0, from: Math.round(at), to: Math.round(end) });
        at = end + between(1, 14) * MINUTE;
      }
    }
  });

  const recent = awake.filter(({ at }) => at >= TURNS_FROM);
  const tasks = HANDOFFS.flatMap(([from, to, count]) =>
    Array.from({ length: count }, () => {
      const usable = recent.filter(({ at }) => at >= Date.parse(MODELS[to].from));
      const { thread, machine, at } = usable[Math.floor(next() * usable.length)]!;
      return { thread, machine, at: Math.round(at + between(1, 20) * MINUTE), from, to };
    }),
  );
  return { prompts: awake, turns, tasks };
}

const usdOf = ({ model: key, at }: DemoPrompt) => (at < SPEND_FROM ? 0 : MODELS[key].usd);
const utcDay = (at: number) => at - (at % DAY);

function historyOf(year: DemoYear, machine: number, spendOf: (prompt: DemoPrompt) => number): WrappedHistory {
  const prompts = year.prompts.filter((prompt) => prompt.machine === machine);
  const turns = year.turns.filter((turn) => turn.machine === machine);
  const tasks = year.tasks.filter((task) => task.machine === machine);
  const threads = Array.from(new Set([...prompts, ...turns, ...tasks].map(({ thread }) => thread)));
  const threadIndex = new Map(threads.map((thread, index) => [thread, index]));
  const t = (thread: string) => threadIndex.get(thread)!;
  const m = (key: ModelKey) => MODEL_KEYS.indexOf(key);

  const items = new Map<string, { t: number; m: number; d: string; usd: number }>();
  const byDay = new Map<string, [number, number, number]>();
  const settled = new Map<number, number>();
  for (const prompt of prompts) {
    const thread = t(prompt.thread);
    settled.set(thread, prompt.at + 20 * MINUTE);
    const usd = spendOf(prompt);
    if (usd === 0) continue;
    const item = items.get(`${thread} ${prompt.model}`) ?? {
      t: thread,
      m: m(prompt.model),
      d: MODELS[prompt.model].driver,
      usd: 0,
    };
    items.set(`${thread} ${prompt.model}`, { ...item, usd: item.usd + usd });
    const day = utcDay(prompt.at);
    byDay.set(`${thread} ${day}`, [thread, day, (byDay.get(`${thread} ${day}`)?.[2] ?? 0) + usd]);
  }
  return {
    threads,
    models: MODEL_KEYS.map((key) => ({ name: MODELS[key].name, family: MODELS[key].family })),
    prompts: prompts.map(({ thread, at, model: key, phone }) => ({
      t: t(thread),
      at,
      f: MODELS[key].family,
      m: m(key),
      ...(phone ? { phone: 1 as const } : {}),
    })),
    settled: Array.from(settled),
    turns: turns.map(({ thread, from, to }) => [t(thread), from, to] as const),
    tasks: tasks.map(({ thread, at, from, to }) => ({ t: t(thread), at, from: m(from), to: m(to) })),
    spend: { since: SPEND_FROM, items: Array.from(items.values()), byDay: Array.from(byDay.values()) },
  };
}

function usageOf(year: DemoYear, machine: number): UsageSummary {
  const totals = {
    uncachedInputTokens: 0,
    cachedInputTokens: 0,
    cacheCreationTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
  };
  const buckets = new Map<string, UsageBucket>();
  for (const prompt of year.prompts) {
    const usd = usdOf(prompt);
    if (prompt.machine !== machine || usd === 0) continue;
    const { name, driver } = MODELS[prompt.model];
    const day = UsageDay.make(new Date(prompt.at).toISOString().slice(0, 10));
    const known = buckets.get(`${day} ${name}`);
    buckets.set(`${day} ${name}`, {
      day,
      provider: PROVIDER[driver],
      model: name,
      totals,
      costUsd: (known?.costUsd ?? 0) + usd,
      t3CostUsd: (known?.t3CostUsd ?? 0) + (prompt.inT3 ? usd : 0),
      cacheSavingsUsd: 0,
      costSource: "modelPriced",
      records: (known?.records ?? 0) + 1,
      unpricedRecords: 0,
      sessions: 1,
    });
  }
  const { id } = MACHINES[machine]!;
  return {
    contractVersion: USAGE_CONTRACT_VERSION,
    readAt: "2026-12-22T00:00:00.000Z",
    timeZone: "UTC",
    sinceDay: UsageDay.make("2026-10-01"),
    untilDay: UsageDay.make("2026-12-21"),
    buckets: Array.from(buckets.values()),
    sources: Array.from(new Set(Object.values(PROVIDER)), (provider) => ({
      fingerprint: { hostId: id, provider, resolvedHomePath: `/demo/${id}/${provider}`, volumeId: id },
      status: "ok" as const,
      scannedFiles: 1,
      skippedFiles: 0,
      malformedRecords: 0,
      distinctSessions: 1,
      message: null,
    })),
    pricing: { status: "fresh", source: "demo", fetchedAt: null, knownModels: MODEL_KEYS.length },
    scanDurationMs: 0,
  };
}

export function demoHistories(): ReadonlyArray<WrappedHistory> {
  const year = demoYear();
  return MACHINES.map((_, machine) => historyOf(year, machine, usdOf));
}

export function demoMachineSources(): ReadonlyArray<WrappedMachineSource> {
  const year = demoYear();
  return MACHINES.map(({ id, label, kind }, machine) => ({
    environmentId: EnvironmentId.make(id),
    label,
    kind,
    history: historyOf(year, machine, (prompt) => (prompt.inT3 ? usdOf(prompt) : 0)),
    usage: usageOf(year, machine),
    hasUnreadAgents: false,
  }));
}

export function demoReport(timeZone = DEMO_TIME_ZONE): WrappedReport {
  const machines = wrappedMachines(demoMachineSources());
  return { ...buildWrappedReport(demoHistories(), timeZone), ...(machines ? { machines } : {}) };
}
