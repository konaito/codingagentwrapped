# Coding Agent Wrapped

[English](README.md) | 日本語

Claude CodeやCodexなどのコーディングエージェントを2026年にどう使ったかを、[T3 Code](https://github.com/pingdotgg/t3code)のWrapped 2026と同じ見た目の画像にするツールです。手元に残っている履歴を読み、T3 Codeを通していない利用も、T3 Codeと同じ数え方で集計します。

T3 Codeの公式のツールではありません。

次の画像は、作り物のデータで作った見本です。

![共有カードの見本](docs/images/card.ja.png)

![スライドの見本](docs/images/slides.ja.jpg)

## 必要なもの

- [Bun](https://bun.sh/)
- Google Chrome。または、`bunx playwright-core install chromium-headless-shell`で入るブラウザ

動かして確かめたのはmacOSとBun 1.4.4の組み合わせだけです。LinuxとWindowsでは確かめていません。

## 使い方

```sh
git clone https://github.com/konaito/codingagentwrapped.git
cd codingagentwrapped
bun install
bun run wrapped --locale ja
```

画像は`artifacts/wrapped/ja/`に出ます。共有カードが4枚（横長と縦長、それぞれ明暗）と、スライドが1枚ずつのPNGです。記録が足りないスライドは、T3 Codeと同じく出ません。

| オプション | 意味 | 既定値 |
| --- | --- | --- |
| `--out <dir>` | 出力先 | `artifacts` |
| `--locale <言語>` | 画像の言語。くり返して指定できる。`en`、`de`、`es`、`fr`、`ja`、`ko`、`pl`、`pt-BR`、`ru`、`sv`、`zh` | `ja`と`en` |
| `--timezone <名前>` | 日と時刻を決める時間帯 | この機械の設定 |
| `--card-spend` | 共有カードの「1スレッドのプロンプト数」の枠を、1年分のAPI換算額に替える。金額を見せてよいか確かめてから共有する | なし |
| `--no-images` | 集計だけを行う | なし |

英語と日本語のほかの言語では、このツールで変えた文が英語で出ます。

画像のほかに次のファイルが出ます。

- `report.json`は、画像に出る数字です
- `history.json`は、数えた記録をT3 Codeの`WrappedHistory`と同じ形にしたものです。プロンプトの本文は入りません
- `breakdown.json`は、数えた行と除いた行の件数、モデルごとの金額です

## 読む履歴

| ツール | 場所 | プロンプト | 作業時間 | 金額 |
| --- | --- | --- | --- | --- |
| Claude Code | `~/.claude/projects`、`$CLAUDE_CONFIG_DIR/projects`、`~/.claude/history.jsonl` | ○ | ○ | ○ |
| Codex | `~/.codex`か`$CODEX_HOME`の`sessions`と`archived_sessions` | ○ | ○ | ○ |
| T3 Code | `~/.t3/userdata/statev2.sqlite` | ○ | ○ | 元のツールの履歴から計算 |
| Grok Build | `~/.grok/sessions` | ○ | ○ | ○ |
| Antigravity | `~/.gemini/antigravity-cli`、`~/.gemini/antigravity/conversations` | ○ | × | ○ |
| opencode | `~/.local/share/opencode/opencode.db` | ○ | × | ○ |
| Cursor | `~/Library/Application Support/Cursor`（macOS）、`~/.cursor/projects` | ○ | × | × |

使っていないツールは飛ばします。Claude CodeとCodexのほかのツールで履歴を読めなかったときは、ツールの名前を表示し、集計から外します。

## 数え方

報告、金額、ほかの人との比較は、T3 Codeのコードを変えずに使って計算します。そのため、次の決まりもT3 Codeと同じです。対象の期間は2026年1月1日から12月21日まで（UTC）、1日の区切りは朝6時、2秒未満の連投は1件です。

T3 Codeは、T3 Codeの中で人が送ったプロンプトだけを数えます。ほかのツールの履歴には人と機械の区別が無いものがあるため、次の決まりを足しました。

- 人が打った文だけをプロンプトに数えます。SDKや`codex exec`からの自動実行、予約実行、ほかのエージェントからの文、subagentへの指示、通知、一時ディレクトリでのセッションは除きます
- Claude Codeの古い記録には、人が打ったという印がありません。`history.jsonl`にある打鍵と一致した行だけを数えます。`history.jsonl`が無いときは全部を数えます
- 会話の記録が消えたClaude Codeのセッションは、`history.jsonl`の打鍵から数えます。モデルは分かりません
- スラッシュコマンドは、プロンプトの総数には入れず、モデルの比較にだけ使います。Codexでスキルだけを呼んだ入力と、Codexの質問への回答も同じ扱いです
- T3 Codeが動かしたセッションは、元のツールの履歴にも残ります。プロンプトと作業時間はT3 Codeの側だけで数え、金額は元のツールの側だけで数えます
- 作業時間とエージェントの同時数には、自動実行と子のセッションも入れます
- エージェントに任せた仕事は、T3 Codeの分と、[Specter](https://github.com/konaito/specter)の台帳（`~/.specter/agents.json`）にある子を数えます。ツールに内蔵のsubagentは、T3 Codeと同じく数えません
- `from agent:… via …`のような行で始まる文は、エージェントが送った文として扱います。作者のツールが付ける行なので、ほかの環境の集計には影響しません

## プライバシー

履歴は外へ送りません。`bun run wrapped`の間に通信するのは、公開の[LiteLLMの単価表](https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json)をGitHubから取るときだけです。`bun install`は、npmのレジストリからパッケージを取ります。

履歴の原本には書き込みません。出力先には次のものが残ります。

- `artifacts/cache/`には、SQLiteの履歴（T3 Code、Cursor、opencode、Antigravity）の複製が残ります。会話の内容が入っていることがあるので、使い終わったら消してください
- `history.json`には、セッションのIDが入ります
- 機械ごとの金額のスライドには、コンピュータの名前が出ます。画像を共有する前に確かめてください

`artifacts/`はGitの対象から外してあります。

## 限界

- 金額は、使ったトークンをAPIの単価で計算した額です。定額プランで払った額ではありません
- Cursorの使用量、消えた記録、単価の無いモデルは金額に入りません。そのため、実際の合計はこれより多いことがあります。単価の無いモデルは、実行したときに表示します
- 「上位3%」のような順位は、全ツールの合計を、T3 Codeに入っているT3 Codeの利用者の分布に当てはめたものです。利用者の多くの数字はT3 Codeの分だけなので、同じ条件の比較ではありません
- T3 CodeはCursorとGrok Buildを1つの系統にまとめ、Grok Buildと表示します。Cursorの利用もこの名前で出ます
- 日時の無いCursorの入力は数えません
- スマートフォンからの入力は、T3 Codeの履歴でだけ見分けられます
- 数えるのは、実行した機械にある履歴だけです
- T3 Codeは、プロンプトが20件未満だとWrappedを出しません。このツールは1件から画像を出すので、少ないと空きの多い画像になります

## T3 Codeとの関係

`vendor/t3code/`に、pingdotgg/t3codeのv0.1.18（コミット`54edf6af83e72fefa86c2977afdd762b9075101c`）から写したファイルがあります。`MANIFEST.json`に、元のファイルと写したファイルのSHA-256があります。数え方を決めるファイルが元と同じことは、試験で確かめています。

数字が全ツールの合計なので、画像の文の一部を変えました。共有カードでは、T3 Codeのロゴの場所に「Coding Agent」と出ます。本家と違い、カードの月別グラフは高さが件数を表します。変えた文の一覧は[docs/copy-changes.md](docs/copy-changes.md)にあります。

## 開発

```sh
bun run test
bun run typecheck
python3 -I scripts/check.py artifacts
```

`scripts/check.py`は、このツールのコードを使わずにClaude CodeとCodexの履歴を読み直し、プロンプトとモデルごとの金額を突き合わせます。先に`bun run wrapped`を実行してください。圧縮されたCodexの履歴を読むには`zstd`が要ります。

見本の画像は、`scripts/demo-report.ts`、`src/render/cli.ts`、`scripts/contact-sheet.ts`で作ります。

## ライセンス

- このツールのために書いたコードはMIT、Copyright (c) 2026 konaitoです（[LICENSE](LICENSE)）
- `vendor/t3code/`、`src/ui/providerLogos.generated.json`、`src/collect/t3.ts`と`src/modelNames.ts`に写した問い合わせと名前の引き方はMIT、Copyright (c) 2026 T3 Tools Inc.です（[LICENSE.t3code](LICENSE.t3code)）
- T3 Codeがビルドした束に入っているパッケージの表示は、[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)にあります

製品の名前とロゴは各社のもので、これらのライセンスの対象ではありません。
