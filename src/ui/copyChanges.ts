export type CopyFile = "slides.tsx" | "WrappedStory.tsx" | "stage.tsx" | "titles.ts";

export interface CopyChange {
  readonly key: string;
  readonly file: CopyFile;
  readonly edits: ReadonlyArray<readonly [from: string, to: string]>;
  readonly en: { readonly before: string; readonly after: string };
  readonly ja: { readonly before: string; readonly after: string };
  readonly jaEntry: unknown;
  readonly reason: string;
}

export interface KeptCopy {
  readonly file: CopyFile;
  readonly source: string;
  readonly text: string;
  readonly reason: string;
}

const OWN = "集計する人の数字は全ツールの合計で、T3 Codeの中だけの数字ではない";
const PLACE = "集計する人の数字は全ツールの合計なので、T3 Codeの利用者の中の順位ではなく、利用者との比較として書く";
const WHOM = "比べる相手は人全体ではなくT3 Codeの利用者で、集計する人の数字は全ツールの合計";

const variable = (i: number) => ({ i, v: "v" });
const key = (i: number, c: unknown) => ({ t: "Key", i, c });
const bold = (i: number, c: unknown) => ({ t: "b", i, c });

const qualification = (
  name: string,
  before: string,
  ja: { readonly before: string; readonly after: string; readonly entry: ReadonlyArray<unknown> },
): CopyChange => {
  const source = before.replace(/\{(\w+)\}/gu, (_, hole: string) =>
    hole === "date" ? "${{ date: format.longDay(busiest.day, locale) }}" : `\${{ ${hole} }}`,
  );
  return {
    key: `all-tools.title.${name}`,
    file: "slides.tsx",
    edits: [
      [
        `gt\`${source}\``,
        `gt({ $_hash: "all-tools.title.${name}" })\`${source.replace("of people", "of T3 Code users")}\``,
      ],
    ],
    en: { before, after: before.replace("of people", "of T3 Code users") },
    ja: { before: ja.before, after: ja.after },
    jaEntry: ja.entry,
    reason: WHOM,
  };
};

export const COPY_CHANGES: ReadonlyArray<CopyChange> = [
  {
    key: "all-tools.card.label",
    file: "stage.tsx",
    edits: [
      [
        "gt`T3 Code Wrapped ${{ year }} share card`",
        'gt({ $_hash: "all-tools.card.label" })`Coding Agent Wrapped ${{ year }} share card`',
      ],
    ],
    en: { before: "T3 Code Wrapped {year} share card", after: "Coding Agent Wrapped {year} share card" },
    ja: { before: "T3 Code Wrapped {year} の共有カード", after: "Coding Agent Wrapped {year} の共有カード" },
    jaEntry: ["Coding Agent Wrapped ", ["year"], " の共有カード"],
    reason: "数字は全ツールの合計なので、製品名として出るT3 CodeをCoding Agentにした（画面には出ない読み上げ用の文）",
  },
  {
    key: "all-tools.card.rank",
    file: "WrappedStory.tsx",
    edits: [
      [
        "gt`Top ${{ percent: format.topPercent(place.topPercent, locale) }}`",
        'gt({ $_hash: "all-tools.card.rank" })`Top ${{ percent: format.topPercent(place.topPercent, locale) }} vs T3 Code`',
      ],
    ],
    en: { before: "Top {percent}", after: "Top {percent} vs T3 Code" },
    ja: { before: "上位 {percent}", after: "T3 Code 比 上位 {percent}" },
    jaEntry: ["T3 Code 比 上位 ", ["percent"]],
    reason: PLACE,
  },
  {
    key: "all-tools.rank",
    file: "slides.tsx",
    edits: [
      ['<T>\n                      Top{" "}', '<T _hash="all-tools.rank">\n                      On par with the top{" "}'],
      [
        "format.topPercent(rank, locale)\n                        )}\n                      </Var>\n                      .",
        'format.topPercent(rank, locale)\n                        )}\n                      </Var>{" "}\n                      of T3 Code users.',
      ],
    ],
    en: { before: "Top {percent}.", after: "On par with the top {percent} of T3 Code users." },
    ja: { before: "上位 {percent}。", after: "T3 Code の利用者と比べると上位 {percent} にあたります。" },
    jaEntry: ["T3 Code の利用者と比べると上位 ", variable(1), " にあたります。"],
    reason: PLACE,
  },
  {
    key: "all-tools.started",
    file: "slides.tsx",
    edits: [
      ['<T>\n          You started before{" "}', '<T _hash="all-tools.started">\n          You were prompting before{" "}'],
      ["of people.\n        </T>", "of T3 Code users started.\n        </T>"],
    ],
    en: {
      before: "You started before {percent} of people.",
      after: "You were prompting before {percent} of T3 Code users started.",
    },
    ja: {
      before: "あなたは {percent} の人より先に始めました。",
      after: "T3 Code 利用者の {percent} より先に始めていました。",
    },
    jaEntry: ["T3 Code 利用者の ", key(1, variable(2)), " より先に始めていました。"],
    reason: "集計する人の開始日は全ツールで最初のプロンプトの日、比べる相手はT3 Codeを使い始めた日",
  },
  {
    key: "all-tools.started.axis",
    file: "slides.tsx",
    edits: [
      [
        "<T>How many of today’s people were already here</T>",
        '<T _hash="all-tools.started.axis">How many of today’s T3 Code users had already started</T>',
      ],
    ],
    en: {
      before: "How many of today’s people were already here",
      after: "How many of today’s T3 Code users had already started",
    },
    ja: {
      before: "今いる人のうち、すでに始めていた割合",
      after: "今の T3 Code 利用者のうち、すでに始めていた割合",
    },
    jaEntry: "今の T3 Code 利用者のうち、すでに始めていた割合",
    reason: "グラフはT3 Codeの利用者の分布で、集計する人はT3 Codeの中にいるとは限らない",
  },
  {
    key: "all-tools.spend",
    file: "slides.tsx",
    edits: [
      ['<T>\n          You ran at least{" "}', '<T _hash="all-tools.spend">\n          You ran at least{" "}'],
      ["worth of agents in T3 Code.", "worth of agents across every tool."],
    ],
    en: {
      before: "You ran at least {usd} worth of agents in T3 Code.",
      after: "You ran at least {usd} worth of agents across every tool.",
    },
    ja: {
      before: "T3 Code で少なくとも {usd} 相当のエージェントを実行しました。",
      after: "全ツールで {usd} 相当以上のエージェントを実行しました。",
    },
    jaEntry: ["全ツールで ", key(1, { t: "Count", i: 2 }), " 相当以上のエージェントを実行しました。"],
    reason: `${OWN}。jaは3行になると札束がモデル名に重なるので、2行に収まる文にした`,
  },
  {
    key: "all-tools.machines.place",
    file: "slides.tsx",
    edits: [
      ['<T>\n            You outspent{" "}', '<T _hash="all-tools.machines.place">\n            You spent more across every tool than{" "}'],
      ["of people in T3 Code.", "of people did in T3 Code."],
    ],
    en: {
      before: "You outspent {percent} of people in T3 Code.",
      after: "You spent more across every tool than {percent} of people did in T3 Code.",
    },
    ja: {
      before: "T3 Code での利用額は {percent} の人を上回りました。",
      after: "全ツールでの利用額は、{percent} の人の T3 Code での利用額を上回りました。",
    },
    jaEntry: ["全ツールでの利用額は、", key(1, variable(2)), " の人の T3 Code での利用額を上回りました。"],
    reason: PLACE,
  },
  {
    key: "all-tools.machines.most",
    file: "slides.tsx",
    edits: [
      [
        "<T>\n            <b>\n              <Var>{format.dollars(list[0]!.usd, locale)}</Var>",
        '<T _hash="all-tools.machines.most">\n            <b>\n              <Var>{format.dollars(list[0]!.usd, locale)}</Var>',
      ],
      [
        "of your <Var>{format.dollars(machines.usd, locale)}</Var> in T3 Code.",
        "of your <Var>{format.dollars(machines.usd, locale)}</Var> across every tool.",
      ],
    ],
    en: {
      before: "{usd} of your {total} in T3 Code.",
      after: "{usd} of your {total} across every tool.",
    },
    ja: {
      before: "T3 Code での合計 {total} のうち {usd} です。",
      after: "全ツールの合計 {total} のうち {usd} です。",
    },
    jaEntry: ["全ツールの合計 ", variable(3), " のうち ", bold(1, variable(2)), " です。"],
    reason: OWN,
  },
  {
    key: "all-tools.machines.recent",
    file: "slides.tsx",
    edits: [
      ['<T>\n            You spent{" "}', '<T _hash="all-tools.machines.recent">\n            You spent{" "}'],
      ["in T3 Code in the last 30 days.", "across every tool in the last 30 days."],
    ],
    en: {
      before: "You spent {usd} in T3 Code in the last 30 days.",
      after: "You spent {usd} across every tool in the last 30 days.",
    },
    ja: {
      before: "直近 30 日間に T3 Code で {usd} 使いました。",
      after: "直近 30 日間に全ツールで {usd} 使いました。",
    },
    jaEntry: ["直近 30 日間に全ツールで ", bold(1, variable(2)), " 使いました。"],
    reason: OWN,
  },
  {
    key: "all-tools.machines.note",
    file: "slides.tsx",
    edits: [
      [
        "<T>The ranking only compares what people spent in T3 Code.</T>",
        '<T _hash="all-tools.machines.note">The ranking compares your spend in every tool with what people spent in T3 Code.</T>',
      ],
    ],
    en: {
      before: "The ranking only compares what people spent in T3 Code.",
      after: "The ranking compares your spend in every tool with what people spent in T3 Code.",
    },
    ja: {
      before: "順位は T3 Code での利用額だけを比べています。",
      after: "順位は、あなたの全ツールでの利用額を、ほかの人の T3 Code での利用額と比べたものです。",
    },
    jaEntry: "順位は、あなたの全ツールでの利用額を、ほかの人の T3 Code での利用額と比べたものです。",
    reason: PLACE,
  },
  {
    key: "all-tools.ranking.dots",
    file: "slides.tsx",
    edits: [
      [
        "gt`Each dot is 1% of people. The bright ones are your group.`",
        'gt({ $_hash: "all-tools.ranking.dots" })`Each dot is 1% of T3 Code users. The bright ones match your numbers.`',
      ],
    ],
    en: {
      before: "Each dot is 1% of people. The bright ones are your group.",
      after: "Each dot is 1% of T3 Code users. The bright ones match your numbers.",
    },
    ja: {
      before: "1つの点は全体の 1% です。明るい点があなたのグループです。",
      after: "1つの点は T3 Code 利用者の 1% です。明るい点があなたの数字にあたる人たちです。",
    },
    jaEntry: "1つの点は T3 Code 利用者の 1% です。明るい点があなたの数字にあたる人たちです。",
    reason: `${PLACE}（画面には出ない読み上げ用の文）`,
  },
  qualification("agentsAtOnce", "You ran {n} agents at once, more than {beat} of people.", {
    before: "同時に{n}体のエージェントを実行し、全体の{beat}を上回りました。",
    after: "同時に{n}体のエージェントを実行し、T3 Code 利用者の{beat}を上回りました。",
    entry: ["同時に", ["n"], "体のエージェントを実行し、T3 Code 利用者の", ["beat"], "を上回りました。"],
  }),
  qualification("tasksHandedOff", "Your agents handed off {n} tasks in a month, more than {beat} of people.", {
    before: "1か月で{n}件のタスクを引き継ぎ、全体の{beat}を上回りました。",
    after: "1か月で{n}件のタスクを引き継ぎ、T3 Code 利用者の{beat}を上回りました。",
    entry: ["1か月で", ["n"], "件のタスクを引き継ぎ、T3 Code 利用者の", ["beat"], "を上回りました。"],
  }),
  qualification("agentMinutesPerPrompt", "Your agents worked {n} minutes per prompt, more than {beat} of people.", {
    before: "1プロンプトあたり{n}分稼働し、全体の{beat}を上回りました。",
    after: "1プロンプトあたり{n}分稼働し、T3 Code 利用者の{beat}を上回りました。",
    entry: ["1プロンプトあたり", ["n"], "分稼働し、T3 Code 利用者の", ["beat"], "を上回りました。"],
  }),
  qualification("busiestDay", "You sent {n} prompts on {date}, more than {beat} of people on their busiest day.", {
    before: "{date}に{n}件のプロンプトを送信し、最多日の記録で全体の{beat}を上回りました。",
    after: "{date}に{n}件のプロンプトを送信し、最多日の記録で T3 Code 利用者の{beat}を上回りました。",
    entry: [["date"], "に", ["n"], "件のプロンプトを送信し、最多日の記録で T3 Code 利用者の", ["beat"], "を上回りました。"],
  }),
  qualification("busiestDayUndated", "You sent {n} prompts in one day, more than {beat} of people.", {
    before: "1日に{n}件のプロンプトを送信し、全体の{beat}を上回りました。",
    after: "1日に{n}件のプロンプトを送信し、T3 Code 利用者の{beat}を上回りました。",
    entry: ["1日に", ["n"], "件のプロンプトを送信し、T3 Code 利用者の", ["beat"], "を上回りました。"],
  }),
  qualification("nightPrompts", "{share} of your prompts came after midnight, more than {beat} of people.", {
    before: "プロンプトの{share}が深夜0時以降で、全体の{beat}を上回りました。",
    after: "プロンプトの{share}が深夜0時以降で、T3 Code 利用者の{beat}を上回りました。",
    entry: ["プロンプトの", ["share"], "が深夜0時以降で、T3 Code 利用者の", ["beat"], "を上回りました。"],
  }),
  qualification("earlyPrompts", "{share} of your prompts came from 5 to 9 AM, more than {beat} of people.", {
    before: "プロンプトの{share}が午前5時〜9時で、全体の{beat}を上回りました。",
    after: "プロンプトの{share}が午前5時〜9時で、T3 Code 利用者の{beat}を上回りました。",
    entry: ["プロンプトの", ["share"], "が午前5時〜9時で、T3 Code 利用者の", ["beat"], "を上回りました。"],
  }),
  qualification("weekendPrompts", "{share} of your prompts came on weekends, more than {beat} of people.", {
    before: "プロンプトの{share}が週末で、全体の{beat}を上回りました。",
    after: "プロンプトの{share}が週末で、T3 Code 利用者の{beat}を上回りました。",
    entry: ["プロンプトの", ["share"], "が週末で、T3 Code 利用者の", ["beat"], "を上回りました。"],
  }),
  qualification("phonePrompts", "{share} of your prompts came from a phone, more than {beat} of people.", {
    before: "プロンプトの{share}がスマホからで、全体の{beat}を上回りました。",
    after: "プロンプトの{share}がスマホからで、T3 Code 利用者の{beat}を上回りました。",
    entry: ["プロンプトの", ["share"], "がスマホからで、T3 Code 利用者の", ["beat"], "を上回りました。"],
  }),
];

export const KEPT_COPY: ReadonlyArray<KeptCopy> = [
  {
    file: "slides.tsx",
    source: "was in T3 Code.",
    text: "{percent} was in T3 Code.",
    reason: "本物のT3 Codeの分（t3Usd）を全ツールの合計（usd）で割った割合",
  },
  {
    file: "slides.tsx",
    source: "<Var>{format.percent(machine.t3Usd / machine.usd, locale)}</Var> in T3 Code",
    text: "{percent} in T3 Code",
    reason: "マシンごとの、本物のT3 Codeの分の割合",
  },
  {
    file: "slides.tsx",
    source: "<T>T3 Code only</T>",
    text: "T3 Code only",
    reason: "ほかのツールの履歴を読めなかったマシンだけに出る",
  },
  {
    file: "slides.tsx",
    source: "<T>Everyone in T3 Code</T>",
    text: "Everyone in T3 Code",
    reason: "比べる相手を正しく言っている注記",
  },
];

export const CARD_NAME = "Coding Agent";

/** 共有カードの左上は図形の「T3」と文字の「Code」でできているので、両方を1つの文字に置き換える。 */
const CARD_NAME_EDITS: ReadonlyArray<readonly [from: string, to: string]> = [
  [
    `  o.push({
    k: "mark",
    mark: T3_MARK,
    x: edge + 8,
    y: nameBase - capH,
    scale: markScale,
    fill: nameInk,
  });
`,
    "",
  ],
  [
    'text(codeX, nameBase, "Code", nameSize,',
    `text(ink(edge + 8, "${CARD_NAME}", nameSize, 600), nameBase, "${CARD_NAME}", nameSize,`,
  ],
];

/** 本家のグラフは全部の月が同じ高さなので、件数に比例する高さの積み上げ棒に替える。 */
const CARD_BARS_EDITS: ReadonlyArray<readonly [from: string, to: string]> = [
  ['import * as format from "./format";\n', 'import * as format from "./format";\nimport { cardBars } from "#card-bars";\n'],
  [
    "    families.forEach(({ start, shares }, index) => {\n",
    "    const bars = cardBars(report, room, FAMILIES);\n    families.forEach(({ start }, index) => {\n",
  ],
  [
    `      let y = chartBottom;
      if (shares) {
        for (const family of FAMILIES) {
          const height = (shares[family] ?? 0) * room;
          if (height < 1) continue;
          y -= height;
          o.push({
            k: "rect",
            x,
            y: y + 2,
            w: step - 8,
            h: Math.max(1, height - 4),
            r: 7,
            fill: familyColor(family, true),
          });
        }
      }
`,
    `      for (const { family, bottom, height } of bars[index]!) {
        o.push({
          k: "rect",
          x,
          y: chartBottom - bottom - height,
          w: step - 8,
          h: height,
          r: 0,
          fill: family ? familyColor(family, true) : "rgba(244,239,230,.3)",
        });
      }
`,
  ],
];

/** `openStory` がページに置く、カードに金額を出すかどうかの値の名前。 */
export const CARD_SPEND_FLAG = "__WRAPPED_CARD_SPEND__";

export const CARD_SPEND_COPY = {
  key: "all-tools.card.spend",
  en: { before: "prompts in one thread", after: "at API prices" },
  ja: { before: "プロンプト（1スレッド）", after: "API 価格換算" },
} as const;

const CARD_SPEND_EDITS: Readonly<Record<string, ReadonlyArray<readonly [from: string, to: string]>>> = {
  "WrappedStory.tsx": [
    [
      "    threads: gt`${plural({ count: report.settledThreads }",
      `    spend:
      (window as any).${CARD_SPEND_FLAG} && report.spend
        ? {
            value: format.dollars(report.spend.totalUsd, locale).replace(/\\d(?=\\D*$)/u, "$&+"),
            label: gt({ $_hash: "${CARD_SPEND_COPY.key}" })\`${CARD_SPEND_COPY.en.after}\`,
          }
        : null,
    threads: gt\`\${plural({ count: report.settledThreads }`,
    ],
  ],
  "shareCard.ts": [
    ["  readonly threads: string;\n", "  readonly threads: string;\n  readonly spend: { readonly value: string; readonly label: string } | null;\n"],
    [
      `report.longestThread
    ? { value: report.longestThread.prompts, label: copy.longestThread }
    : report.settledThreads > 0
      ? { value: report.settledThreads, label: copy.threads }
      : null;`,
      `copy.spend
    ? copy.spend
    : report.longestThread
      ? { value: format.count(report.longestThread.prompts, copy.locale), label: copy.longestThread }
      : report.settledThreads > 0
        ? { value: format.count(report.settledThreads, copy.locale), label: copy.threads }
        : null;`,
    ],
    ["format.count(secondStat.value, copy.locale)", "secondStat.value"],
  ],
};

const COPY_FILES: ReadonlyArray<string> = ["slides.tsx", "WrappedStory.tsx", "stage.tsx", "titles.ts"] satisfies CopyFile[];
const CLAIMS = /T3 Code|\bpeople\b|\beveryone\b/iu;

const replaceOnce = (text: string, from: string, to: string, where: string) => {
  const found = text.split(from).length - 1;
  if (found !== 1) throw new Error(`${where}: 本家の文が ${found} 回見つかった（1回のはず）: ${from}`);
  return text.replace(from, () => to);
};

const withoutComments = (text: string) =>
  text.replace(/\/\*[\s\S]*?\*\//gu, "").replace(/^\s*\/\/.*$/gmu, "");

const applySpendEdits = (file: string, source: string) =>
  (CARD_SPEND_EDITS[file] ?? []).reduce(
    (text, [from, to]) => replaceOnce(text, from, to, `${file} カードの金額`),
    source,
  );

export function applyCopyChanges(
  file: string,
  source: string,
  changes: ReadonlyArray<CopyChange> = COPY_CHANGES,
): string {
  if (file === "shareCard.ts") {
    return applySpendEdits(
      file,
      [...CARD_NAME_EDITS, ...CARD_BARS_EDITS].reduce(
        (text, [from, to]) => replaceOnce(text, from, to, "shareCard.ts カードの名前とグラフ"),
        source,
      ),
    );
  }
  if (!COPY_FILES.includes(file)) return source;
  let changed = source;
  let unread = source;
  for (const { key, file: target, edits } of changes) {
    if (target !== file) continue;
    for (const [from, to] of edits) {
      changed = replaceOnce(changed, from, to, `${file} ${key}`);
      unread = replaceOnce(unread, from, "", `${file} ${key}`);
    }
  }
  for (const { file: target, source: kept } of KEPT_COPY) {
    if (target === file) unread = replaceOnce(unread, kept, "", `${file} 残す文`);
  }
  const missed = withoutComments(unread)
    .split("\n")
    .find((line) => CLAIMS.test(line));
  if (missed) throw new Error(`${file}: 直すか残すかを決めていない文がある: ${missed.trim()}`);
  return applySpendEdits(file, changed);
}

export const jaOverrides = (): Record<string, unknown> =>
  Object.fromEntries([
    ...COPY_CHANGES.map(({ key, jaEntry }) => [key, jaEntry]),
    [CARD_SPEND_COPY.key, CARD_SPEND_COPY.ja.after],
  ]);
