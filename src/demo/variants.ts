import type { WrappedReport, WrappedRanking, WrappedTitle } from "@t3tools/shared/wrappedReport";

import { demoReport } from "./history.ts";

const RANKED: ReadonlyArray<readonly [WrappedRanking, WrappedTitle, value: number, typical: number]> = [
  ["agentsAtOnce", "airTrafficController", 24, 3],
  ["tasksHandedOff", "middleManager", 2830, 45],
  ["agentMinutesPerPrompt", "absenteeBoss", 36, 6.1],
  ["busiestDay", "speedrunner", 232, 38],
  ["nightPrompts", "nightShift", 0.42, 0.05],
  ["earlyPrompts", "openingShift", 0.31, 0.029],
  ["weekendPrompts", "weekendWarrior", 0.72, 0.213],
  ["phonePrompts", "remoteWorker", 0.66, 0.026],
];

const without = (report: WrappedReport, ...keys: ReadonlyArray<keyof WrappedReport>): WrappedReport =>
  Object.fromEntries(
    Object.entries(report).filter(([key]) => !keys.includes(key as keyof WrappedReport)),
  ) as unknown as WrappedReport;

export function demoVariants(): Readonly<Record<string, WrappedReport>> {
  const report = demoReport();
  const machines = report.machines!;
  const spend = report.spend!;
  const { topPercent: _, ...unranked } = spend;
  const { peakDay: __, ...withoutPeak } = spend;
  const alone = { ...machines, countsOtherTools: false, isComplete: false };
  const ranked = RANKED.map(([stat, title, value, typical], index) => [
    `ranked-${stat}`,
    {
      ...report,
      title,
      rankings: [
        { stat, value, typical, topPercent: 0.4 },
        ...[RANKED[(index + 1) % RANKED.length]!].map(([other, , otherValue, otherTypical]) => ({
          stat: other,
          value: otherValue,
          typical: otherTypical,
          topPercent: 3.2,
        })),
      ],
    } satisfies WrappedReport,
  ] as const);
  return {
    ...Object.fromEntries(ranked),
    "agents-slide": without(report, "away", "workday"),
    "first-prompts": without(report, "startedBeforePercent"),
    "machines-at-least": {
      ...report,
      machines: {
        ...machines,
        isComplete: false,
        list: machines.list.map((machine, index) =>
          index === 0 ? machine : { ...machine, countsOtherTools: index !== 1, isComplete: false },
        ),
      },
    },
    "machines-place": { ...report, machines: alone },
    "machines-most": { ...report, machines: alone, spend: unranked },
    "spend-contrast": {
      ...report,
      spend: { ...spend, contrast: { promptFamily: "codex", spendFamily: "claude", spendShare: 0.71 } },
    },
    "spend-plain": { ...report, spend: withoutPeak },
    "busiest-day-undated": {
      ...report,
      title: "speedrunner",
      rankings: [{ stat: "busiestDay", value: 999, typical: 38, topPercent: 0.4 }],
    },
    unranked: { ...report, rankings: [], title: "regular" },
  };
}
