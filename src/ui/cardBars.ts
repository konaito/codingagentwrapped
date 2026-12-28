import type { WrappedFamily } from "@t3tools/contracts/wrapped";
import type { WrappedReport } from "@t3tools/shared/wrappedReport";

export interface CardBarSegment {
  /** 件数が少なくて report に割合が無い期間は null。 */
  readonly family: WrappedFamily | null;
  readonly bottom: number;
  readonly height: number;
}

const DAY = 86_400_000;
const PIXELS_PER_UNIT = 2;
const snap = (height: number) => Math.round(height * PIXELS_PER_UNIT) / PIXELS_PER_UNIT;

const isIn = (day: string, start: string, unit: WrappedReport["unit"]) => {
  if (unit === "month") return day.slice(0, 7) === start.slice(0, 7);
  const days = (Date.parse(day) - Date.parse(start)) / DAY;
  return days >= 0 && days < (unit === "week" ? 7 : 1);
};

export function cardBars(
  { families = [], unit, daily }: Pick<WrappedReport, "families" | "unit" | "daily">,
  room: number,
  order: ReadonlyArray<WrappedFamily>,
): ReadonlyArray<ReadonlyArray<CardBarSegment>> {
  const counts = families.map(({ start }) =>
    daily.reduce((total, { day, prompts }) => (isIn(day, start, unit) ? total + prompts : total), 0),
  );
  const most = Math.max(1, ...counts);
  return families.map(({ shares }, index) => {
    const height = (counts[index]! / most) * room;
    const parts = shares
      ? order.map((family) => ({ family, share: shares[family] ?? 0 }))
      : [{ family: null, share: 1 }];
    let stacked = 0;
    return parts.flatMap(({ family, share }) => {
      const bottom = snap(stacked * height);
      stacked += share;
      const top = snap(stacked * height);
      return top > bottom ? [{ family, bottom, height: top - bottom }] : [];
    });
  });
}
