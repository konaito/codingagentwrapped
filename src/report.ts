import { buildWrappedReport, type WrappedReport } from "@t3tools/shared/wrappedReport";
import type { Everything } from "./collect/index.ts";
import { buildHistory, isInYear, priceUsage, type BuiltHistory } from "./history.ts";
import { machinesOf, type Machine } from "./machine.ts";
import type { RateTable } from "../vendor/t3code/apps/server/src/usage/usagePricing.ts";

export interface BuiltReport extends BuiltHistory {
  readonly report: WrappedReport;
  readonly promptsByTool: Readonly<Record<string, number>>;
}

/** 金額の記録を手元に残さないツールか、読めなかったツールか、消えた履歴か、単価の無いモデルがあれば、合計は下限になる。 */
export function isSpendComplete({ sources, skipped }: Everything, pricing: BuiltHistory["pricing"]): boolean {
  const hasUnreadTool = (sources["Cursor"]?.prompts ?? []).some(({ at }) => isInYear(at));
  const hasLostSessions = ((sources["Claude Code"]?.counts ?? {})["lost:human"] ?? 0) > 0;
  return skipped.length === 0 && !hasUnreadTool && !hasLostSessions && pricing.every(({ isPriced }) => isPriced);
}

export function buildReport(
  everything: Everything,
  table: RateTable,
  timeZone: string,
  machine: Machine,
): BuiltReport {
  const sources = Object.values(everything.sources);
  const built = buildHistory(sources, table);
  const usd = built.pricing.reduce((sum, row) => sum + row.usd, 0);
  const t3Usd = sources
    .flatMap(({ usage }) => usage)
    .filter(({ thread, record }) => everything.t3.nativeSessions.has(thread) && isInYear(record.timestampMs))
    .reduce((sum, usage) => sum + (priceUsage(table, usage) ?? 0), 0);
  const machines = machinesOf(machine, {
    usd,
    t3Usd,
    isComplete: isSpendComplete(everything, built.pricing),
  });
  return {
    ...built,
    promptsByTool: Object.fromEntries(
      Object.entries(everything.sources).map(([name, source]) => [
        name,
        buildWrappedReport([buildHistory([source], table).history], timeZone).prompts,
      ]),
    ),
    report: { ...buildWrappedReport([built.history], timeZone), ...(machines ? { machines } : {}) },
  };
}
