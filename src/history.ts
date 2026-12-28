import type { WrappedHistory, WrappedModel } from "@t3tools/contracts/wrapped";
import { COMPARED_FROM, WRAPPED_FROM, WRAPPED_UNTIL } from "@t3tools/shared/wrappedEveryone";
import { wrappedFamilyOf } from "@t3tools/shared/wrappedReport";
import {
  lookupRate,
  priceUsageWithCacheSavings,
  type RateTable,
} from "../vendor/t3code/apps/server/src/usage/usagePricing.ts";
import type { Collected, CollectedUsage } from "./collect/types.ts";
import { modelIdCandidates, resolveModel } from "./modelNames.ts";

const FROM = Date.parse(WRAPPED_FROM);
const UNTIL = Date.parse(WRAPPED_UNTIL);
const COMPARED = Date.parse(COMPARED_FROM);
const DAY_MS = 86_400_000;

export const isInYear = (at: number) => at >= FROM && at < UNTIL;
const within = (at: number, from = FROM) => at >= from && at < UNTIL;
const cents = (usd: number) => Math.round(usd * 100) / 100;

export interface PricedModel {
  readonly driver: string;
  readonly model: string;
  readonly usd: number;
  readonly requests: number;
  readonly tokens: number;
  readonly isPriced: boolean;
}

export interface BuiltHistory {
  readonly history: WrappedHistory;
  readonly pricing: ReadonlyArray<PricedModel>;
}

export function priceUsage(table: RateTable, { record }: CollectedUsage): number | null {
  const priced = priceUsageWithCacheSavings(table, record);
  if (priced.costSource !== "unpriced") return priced.costUsd;
  const listed = modelIdCandidates(record.model).find((id) => lookupRate(table, id) !== null);
  return listed === undefined
    ? null
    : priceUsageWithCacheSavings(table, { ...record, model: listed }).costUsd;
}

/** 集めた記録を本家の `WrappedService.compute` と同じ形にする。 */
export function buildHistory(sources: ReadonlyArray<Collected>, table: RateTable): BuiltHistory {
  const threads = new Map<string, number>();
  const thread = (id: string) => {
    const index = threads.get(id) ?? threads.size;
    threads.set(id, index);
    return index;
  };
  const models: WrappedModel[] = [];
  const modelIndexes = new Map<string, number>();
  const model = (driver: string, id: string | null) => {
    const named = id === null ? null : resolveModel(driver, id);
    if (!named) return undefined;
    const known = modelIndexes.get(named.name);
    if (known !== undefined) return known;
    modelIndexes.set(named.name, models.length);
    return models.push({ name: named.name, family: wrappedFamilyOf(driver, named.slug) }) - 1;
  };

  const prompts = sources
    .flatMap((source) => source.prompts)
    .filter(({ at }) => within(at))
    .sort((a, b) => a.at - b.at)
    .map((prompt): WrappedHistory["prompts"][number] => {
      const m = model(prompt.driver, prompt.model);
      return {
        t: thread(prompt.thread),
        at: prompt.at,
        f: m === undefined ? wrappedFamilyOf(prompt.driver, prompt.model ?? "") : models[m]!.family,
        ...(m === undefined ? {} : { m }),
        ...(prompt.phone ? { phone: 1 as const } : {}),
        ...(prompt.untyped ? { untyped: 1 as const } : {}),
      };
    });

  const spendTotals = new Map<string, { t: number; m: number | undefined; d: string; usd: number }>();
  const dayTotals = new Map<string, { t: number; dayMs: number; usd: number }>();
  const pricing = new Map<string, { driver: string; model: string; usd: number; requests: number; tokens: number; isPriced: boolean }>();
  let since = Infinity;
  for (const usage of sources.flatMap((source) => source.usage)) {
    const { driver, record } = usage;
    if (!within(record.timestampMs)) continue;
    const usd = priceUsage(table, usage);
    const { totals } = record;
    const key = `${driver}\n${record.model}\n${usd !== null}`;
    const tally = pricing.get(key) ?? { driver, model: record.model, usd: 0, requests: 0, tokens: 0, isPriced: usd !== null };
    tally.usd += usd ?? 0;
    tally.requests += 1;
    tally.tokens += totals.uncachedInputTokens + totals.cachedInputTokens + totals.cacheCreationTokens + totals.outputTokens;
    pricing.set(key, tally);
    if (usd === null || !(usd > 0)) continue;
    since = Math.min(since, record.timestampMs);
    const t = thread(usage.thread);
    const m = model(driver, record.model);
    const spendKey = `${t}:${m ?? ""}:${driver}`;
    const spend = spendTotals.get(spendKey);
    if (spend) spend.usd += usd;
    else spendTotals.set(spendKey, { t, m, d: driver, usd });
    const dayMs = Math.floor(record.timestampMs / DAY_MS) * DAY_MS;
    const dayKey = `${t}:${dayMs}`;
    const day = dayTotals.get(dayKey);
    if (day) day.usd += usd;
    else dayTotals.set(dayKey, { t, dayMs, usd });
  }

  const history: WrappedHistory = {
    prompts,
    settled: sources
      .flatMap((source) => source.settled)
      .filter(({ at }) => within(at))
      .map(({ thread: id, at }) => [thread(id), at] as const),
    turns: sources
      .flatMap((source) => source.turns)
      .filter(({ endedAt }) => within(endedAt, COMPARED))
      .map(({ thread: id, startedAt, endedAt }) => [thread(id), startedAt, endedAt] as const),
    tasks: sources
      .flatMap((source) => source.tasks)
      .filter(({ at }) => within(at))
      .map((task) => {
        const from = model(task.from.driver, task.from.model);
        const to = model(task.to.driver, task.to.model);
        return {
          t: thread(task.thread),
          at: task.at,
          ...(from === undefined ? {} : { from }),
          ...(to === undefined ? {} : { to }),
        };
      }),
    spend: {
      since: Number.isFinite(since) ? since : 0,
      items: Array.from(spendTotals.values())
        .map(({ t, m, d, usd }) => ({ t, ...(m === undefined ? {} : { m }), d, usd: cents(usd) }))
        .filter(({ usd }) => usd > 0),
      byDay: Array.from(dayTotals.values())
        .map(({ t, dayMs, usd }) => [t, dayMs, cents(usd)] as const)
        .filter(([, , usd]) => usd > 0),
    },
    threads: Array.from(threads.keys()),
    models,
  };
  return {
    history,
    pricing: Array.from(pricing.values()).sort((a, b) => b.usd - a.usd || b.tokens - a.tokens),
  };
}
