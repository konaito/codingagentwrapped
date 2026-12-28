# 本家から直した文

本家（pingdotgg/t3code v0.1.18）の画面の文のうち、直した文と残した文の一覧です。この文書は`src/ui/copyChanges.ts`から`bun scripts/copy-doc.ts`で作ります。

このリポジトリは、T3 Codeを通していないClaude CodeやCodexなどの利用も合算した数字を画面に渡します。一方で、ほかの人との比較はT3 Codeの利用者の分布が基準です。本家の文のままだと事実と違う内容になる箇所を直しました。

`vendor/`のソースは変えず、ビルドの途中で対応表を当てます。本家の文が見つからないとき、直すか残すかを決めていない文があるときは、ビルドが失敗します。enとja以外の言語では、直した文は英語で出ます。

## 直した文（20件）

| en 元の文 | en 新しい文 | ja 元の文 | ja 新しい文 | 理由 |
| --- | --- | --- | --- | --- |
| T3 Code Wrapped {year} share card | Coding Agent Wrapped {year} share card | T3 Code Wrapped {year} の共有カード | Coding Agent Wrapped {year} の共有カード | 数字は全ツールの合計なので、製品名として出るT3 CodeをCoding Agentにした（画面には出ない読み上げ用の文） |
| Top {percent} | Top {percent} vs T3 Code | 上位 {percent} | T3 Code 比 上位 {percent} | 集計する人の数字は全ツールの合計なので、T3 Codeの利用者の中の順位ではなく、利用者との比較として書く |
| Top {percent}. | On par with the top {percent} of T3 Code users. | 上位 {percent}。 | T3 Code の利用者と比べると上位 {percent} にあたります。 | 集計する人の数字は全ツールの合計なので、T3 Codeの利用者の中の順位ではなく、利用者との比較として書く |
| You started before {percent} of people. | You were prompting before {percent} of T3 Code users started. | あなたは {percent} の人より先に始めました。 | T3 Code 利用者の {percent} より先に始めていました。 | 集計する人の開始日は全ツールで最初のプロンプトの日、比べる相手はT3 Codeを使い始めた日 |
| How many of today’s people were already here | How many of today’s T3 Code users had already started | 今いる人のうち、すでに始めていた割合 | 今の T3 Code 利用者のうち、すでに始めていた割合 | グラフはT3 Codeの利用者の分布で、集計する人はT3 Codeの中にいるとは限らない |
| You ran at least {usd} worth of agents in T3 Code. | You ran at least {usd} worth of agents across every tool. | T3 Code で少なくとも {usd} 相当のエージェントを実行しました。 | 全ツールで {usd} 相当以上のエージェントを実行しました。 | 集計する人の数字は全ツールの合計で、T3 Codeの中だけの数字ではない。jaは3行になると札束がモデル名に重なるので、2行に収まる文にした |
| You outspent {percent} of people in T3 Code. | You spent more across every tool than {percent} of people did in T3 Code. | T3 Code での利用額は {percent} の人を上回りました。 | 全ツールでの利用額は、{percent} の人の T3 Code での利用額を上回りました。 | 集計する人の数字は全ツールの合計なので、T3 Codeの利用者の中の順位ではなく、利用者との比較として書く |
| {usd} of your {total} in T3 Code. | {usd} of your {total} across every tool. | T3 Code での合計 {total} のうち {usd} です。 | 全ツールの合計 {total} のうち {usd} です。 | 集計する人の数字は全ツールの合計で、T3 Codeの中だけの数字ではない |
| You spent {usd} in T3 Code in the last 30 days. | You spent {usd} across every tool in the last 30 days. | 直近 30 日間に T3 Code で {usd} 使いました。 | 直近 30 日間に全ツールで {usd} 使いました。 | 集計する人の数字は全ツールの合計で、T3 Codeの中だけの数字ではない |
| The ranking only compares what people spent in T3 Code. | The ranking compares your spend in every tool with what people spent in T3 Code. | 順位は T3 Code での利用額だけを比べています。 | 順位は、あなたの全ツールでの利用額を、ほかの人の T3 Code での利用額と比べたものです。 | 集計する人の数字は全ツールの合計なので、T3 Codeの利用者の中の順位ではなく、利用者との比較として書く |
| Each dot is 1% of people. The bright ones are your group. | Each dot is 1% of T3 Code users. The bright ones match your numbers. | 1つの点は全体の 1% です。明るい点があなたのグループです。 | 1つの点は T3 Code 利用者の 1% です。明るい点があなたの数字にあたる人たちです。 | 集計する人の数字は全ツールの合計なので、T3 Codeの利用者の中の順位ではなく、利用者との比較として書く（画面には出ない読み上げ用の文） |
| You ran {n} agents at once, more than {beat} of people. | You ran {n} agents at once, more than {beat} of T3 Code users. | 同時に{n}体のエージェントを実行し、全体の{beat}を上回りました。 | 同時に{n}体のエージェントを実行し、T3 Code 利用者の{beat}を上回りました。 | 比べる相手は人全体ではなくT3 Codeの利用者で、集計する人の数字は全ツールの合計 |
| Your agents handed off {n} tasks in a month, more than {beat} of people. | Your agents handed off {n} tasks in a month, more than {beat} of T3 Code users. | 1か月で{n}件のタスクを引き継ぎ、全体の{beat}を上回りました。 | 1か月で{n}件のタスクを引き継ぎ、T3 Code 利用者の{beat}を上回りました。 | 比べる相手は人全体ではなくT3 Codeの利用者で、集計する人の数字は全ツールの合計 |
| Your agents worked {n} minutes per prompt, more than {beat} of people. | Your agents worked {n} minutes per prompt, more than {beat} of T3 Code users. | 1プロンプトあたり{n}分稼働し、全体の{beat}を上回りました。 | 1プロンプトあたり{n}分稼働し、T3 Code 利用者の{beat}を上回りました。 | 比べる相手は人全体ではなくT3 Codeの利用者で、集計する人の数字は全ツールの合計 |
| You sent {n} prompts on {date}, more than {beat} of people on their busiest day. | You sent {n} prompts on {date}, more than {beat} of T3 Code users on their busiest day. | {date}に{n}件のプロンプトを送信し、最多日の記録で全体の{beat}を上回りました。 | {date}に{n}件のプロンプトを送信し、最多日の記録で T3 Code 利用者の{beat}を上回りました。 | 比べる相手は人全体ではなくT3 Codeの利用者で、集計する人の数字は全ツールの合計 |
| You sent {n} prompts in one day, more than {beat} of people. | You sent {n} prompts in one day, more than {beat} of T3 Code users. | 1日に{n}件のプロンプトを送信し、全体の{beat}を上回りました。 | 1日に{n}件のプロンプトを送信し、T3 Code 利用者の{beat}を上回りました。 | 比べる相手は人全体ではなくT3 Codeの利用者で、集計する人の数字は全ツールの合計 |
| {share} of your prompts came after midnight, more than {beat} of people. | {share} of your prompts came after midnight, more than {beat} of T3 Code users. | プロンプトの{share}が深夜0時以降で、全体の{beat}を上回りました。 | プロンプトの{share}が深夜0時以降で、T3 Code 利用者の{beat}を上回りました。 | 比べる相手は人全体ではなくT3 Codeの利用者で、集計する人の数字は全ツールの合計 |
| {share} of your prompts came from 5 to 9 AM, more than {beat} of people. | {share} of your prompts came from 5 to 9 AM, more than {beat} of T3 Code users. | プロンプトの{share}が午前5時〜9時で、全体の{beat}を上回りました。 | プロンプトの{share}が午前5時〜9時で、T3 Code 利用者の{beat}を上回りました。 | 比べる相手は人全体ではなくT3 Codeの利用者で、集計する人の数字は全ツールの合計 |
| {share} of your prompts came on weekends, more than {beat} of people. | {share} of your prompts came on weekends, more than {beat} of T3 Code users. | プロンプトの{share}が週末で、全体の{beat}を上回りました。 | プロンプトの{share}が週末で、T3 Code 利用者の{beat}を上回りました。 | 比べる相手は人全体ではなくT3 Codeの利用者で、集計する人の数字は全ツールの合計 |
| {share} of your prompts came from a phone, more than {beat} of people. | {share} of your prompts came from a phone, more than {beat} of T3 Code users. | プロンプトの{share}がスマホからで、全体の{beat}を上回りました。 | プロンプトの{share}がスマホからで、T3 Code 利用者の{beat}を上回りました。 | 比べる相手は人全体ではなくT3 Codeの利用者で、集計する人の数字は全ツールの合計 |

## カードの名前

共有カードの左上にあるT3 Codeのロゴ（図形の「T3」と文字の「Code」）は、「Coding Agent」という文字に置き換えます。画像の数字は全ツールの合計だからです。

## カードの月別グラフ

本家は全部の月を同じ高さの帯で描き、色で割合だけを表します。このツールは、棒の高さをその月のプロンプトの件数に比例させ、棒の中の色で割合を表します。縦軸は0から始まり、いちばん多い月が枠の高さいっぱいになります。記録の期間が短いときは、週か日ごとの棒になります。件数が少なくて割合を出さない期間は、灰色の棒で件数だけを表します。「乗り換え」のスライドのグラフは本家のままです。

## `--card-spend`を付けたときだけ変わる枠

共有カードの「1つのスレッドで最多のプロンプト数」の枠を、金額の枠に替えます。この枠が無い記録では、完了したスレッド数の枠を替えるか、枠を足します。金額は`report.spend.totalUsd`（全ツールの合計）で、金額のスライドと同じ丸め方をします。スライドの「at least」にあたる印として、数字の後ろに「+」を付けます。金額の記録が無いときは元の枠のまま出します。

|  | 元の枠 | 金額の枠 |
| --- | --- | --- |
| en | {n} prompts in one thread | {usd}+ at API prices |
| ja | {n} プロンプト（1スレッド） | {usd}+ API 価格換算 |

本家はカードに金額を出しません。利用者が気づかずに金額を共有しないよう、既定では付けません。

## T3 Codeと書いたまま残した文（4件）

| 文 | 理由 |
| --- | --- |
| {percent} was in T3 Code. | 本物のT3 Codeの分（t3Usd）を全ツールの合計（usd）で割った割合 |
| {percent} in T3 Code | マシンごとの、本物のT3 Codeの分の割合 |
| T3 Code only | ほかのツールの履歴を読めなかったマシンだけに出る |
| Everyone in T3 Code | 比べる相手を正しく言っている注記 |

「Typical is {n}」（jaは「一般的には {n}」）も残しました。{n}はT3 Codeの利用者の中央値で、この文は必ず「On par with the top {percent} of T3 Code users.」の直後に出ます。

点の図とグラフの「You」（jaは「あなた」）の印も残しました。集計する人の数字がT3 Codeの利用者の分布のどこにあたるかを示す印です。
