import { CARD_NAME, COPY_CHANGES, KEPT_COPY } from "./copyChanges.ts";

const row = (...cells: ReadonlyArray<string>) => `| ${cells.map((cell) => cell.replaceAll("|", "\\|")).join(" | ")} |`;

export function copyDoc(): string {
  return `${[
    "# 本家から直した文",
    "",
    "本家（pingdotgg/t3code v0.1.18）の画面の文のうち、直した文と残した文の一覧です。この文書は`src/ui/copyChanges.ts`から`bun scripts/copy-doc.ts`で作ります。",
    "",
    "このリポジトリは、T3 Codeを通していないClaude CodeやCodexなどの利用も合算した数字を画面に渡します。一方で、ほかの人との比較はT3 Codeの利用者の分布が基準です。本家の文のままだと事実と違う内容になる箇所を直しました。",
    "",
    "`vendor/`のソースは変えず、ビルドの途中で対応表を当てます。本家の文が見つからないとき、直すか残すかを決めていない文があるときは、ビルドが失敗します。enとja以外の言語では、直した文は英語で出ます。",
    "",
    `## 直した文（${COPY_CHANGES.length}件）`,
    "",
    row("en 元の文", "en 新しい文", "ja 元の文", "ja 新しい文", "理由"),
    row("---", "---", "---", "---", "---"),
    ...COPY_CHANGES.map(({ en, ja, reason }) => row(en.before, en.after, ja.before, ja.after, reason)),
    "",
    "## カードの名前",
    "",
    `共有カードの左上にあるT3 Codeのロゴ（図形の「T3」と文字の「Code」）は、「${CARD_NAME}」という文字に置き換えます。画像の数字は全ツールの合計だからです。`,
    "",
    `## T3 Codeと書いたまま残した文（${KEPT_COPY.length}件）`,
    "",
    row("文", "理由"),
    row("---", "---"),
    ...KEPT_COPY.map(({ text, reason }) => row(text, reason)),
    "",
    "「Typical is {n}」（jaは「一般的には {n}」）も残しました。{n}はT3 Codeの利用者の中央値で、この文は必ず「On par with the top {percent} of T3 Code users.」の直後に出ます。",
    "",
    "点の図とグラフの「You」（jaは「あなた」）の印も残しました。集計する人の数字がT3 Codeの利用者の分布のどこにあたるかを示す印です。",
  ].join("\n")}\n`;
}
