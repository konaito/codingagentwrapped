# Coding Agent Wrapped

English | [日本語](README.ja.md)

Turn your 2026 with Claude Code, Codex and other coding agents into shareable images, in the style of [T3 Code](https://github.com/pingdotgg/t3code)'s Wrapped 2026. It reads the history already on your machine and counts it the way T3 Code does, including usage that never went through T3 Code.

This is an unofficial project. It is not made or endorsed by T3 Code.

The images below were made from invented data.

![Sample share card](docs/images/card.en.png)

![Sample slides](docs/images/slides.en.jpg)

## Requirements

- [Bun](https://bun.sh/)
- Google Chrome, or the headless browser installed by `bunx playwright-core install chromium-headless-shell`

It has been run on macOS with Bun 1.4.4 only. Linux and Windows are untested.

## Usage

```sh
git clone https://github.com/konaito/codingagentwrapped.git
cd codingagentwrapped
bun install
bun run wrapped --locale en
```

The images are written to `artifacts/wrapped/en/`: four share cards (landscape and portrait, dark and light) and one PNG per slide. Slides without enough data are left out, as in T3 Code.

| Option | Meaning | Default |
| --- | --- | --- |
| `--out <dir>` | Output directory | `artifacts` |
| `--locale <locale>` | Image language, repeatable: `en`, `de`, `es`, `fr`, `ja`, `ko`, `pl`, `pt-BR`, `ru`, `sv`, `zh` | `ja` and `en` |
| `--timezone <name>` | Time zone for days and hours | This machine's setting |
| `--card-spend` | Show your yearly amount at API prices on the share cards, instead of the most prompts in one thread. Check that you are fine with sharing the amount | Off |
| `--no-images` | Count only, without drawing | Off |

In languages other than English and Japanese, the sentences this project changed appear in English.

Three JSON files are written next to the images:

- `report.json` has the numbers shown in the images
- `history.json` has the counted records in T3 Code's `WrappedHistory` format, without prompt text
- `breakdown.json` has the number of rows counted and excluded, and the amount per model

## History it reads

| Tool | Location | Prompts | Working time | Spend |
| --- | --- | --- | --- | --- |
| Claude Code | `~/.claude/projects`, `$CLAUDE_CONFIG_DIR/projects`, `~/.claude/history.jsonl` | Yes | Yes | Yes |
| Codex | `sessions` and `archived_sessions` in `~/.codex` or `$CODEX_HOME` | Yes | Yes | Yes |
| T3 Code | `~/.t3/userdata/statev2.sqlite` | Yes | Yes | From the underlying tool's history |
| Grok Build | `~/.grok/sessions` | Yes | Yes | Yes |
| Antigravity | `~/.gemini/antigravity-cli`, `~/.gemini/antigravity/conversations` | Yes | No | Yes |
| opencode | `~/.local/share/opencode/opencode.db` | Yes | No | Yes |
| Cursor | `~/Library/Application Support/Cursor` (macOS), `~/.cursor/projects` | Yes | No | No |

Tools you do not use are skipped. If the history of a tool other than Claude Code and Codex cannot be read, the tool is named in the output and left out.

## How it counts

The report, the amounts and the comparison with other people come from T3 Code's own code, copied unchanged. The rules are therefore the same: the period is January 1 to December 21, 2026 (UTC), a day starts at 6 AM, and prompts sent less than two seconds apart count as one.

T3 Code counts only prompts that a person sent inside T3 Code. Other tools do not always record who wrote a prompt, so these rules were added:

- Only text typed by a person counts as a prompt. Automated runs from an SDK or `codex exec`, scheduled runs, messages from other agents, instructions to subagents, notifications and sessions in temporary directories are excluded
- Older Claude Code records do not say whether a person typed the text. They count only if they match an entry in `history.jsonl`. If that file does not exist, all of them count
- Claude Code sessions whose transcripts have been deleted are counted from `history.jsonl`, without a model
- Slash commands are left out of the prompt total and used only when comparing models. Codex inputs that only call a skill, and answers to Codex questions, are treated the same way
- Sessions that T3 Code ran also appear in the underlying tool's history. Their prompts and working time are taken from T3 Code only, and their spend from the underlying tool only
- Working time and the number of agents at once include automated runs and child sessions
- Handed-off tasks are those in T3 Code, plus child sessions listed by [Specter](https://github.com/konaito/specter) in `~/.specter/agents.json`. Built-in subagents are not counted, as in T3 Code
- Text that starts with a line such as `from agent:… via …` is treated as sent by an agent. The author's own tools add this line, and it does not affect other setups

## Privacy

Your history is not sent anywhere. While `bun run wrapped` runs, the only network request is a download of the public [LiteLLM price table](https://github.com/BerriAI/litellm/blob/main/model_prices_and_context_window.json) from GitHub. `bun install` downloads packages from the npm registry.

Original history files are not modified. The following stays in the output directory:

- `artifacts/cache/` holds copies of the SQLite histories (T3 Code, Cursor, opencode, Antigravity), which can include your conversations. Delete it when you are done
- `history.json` contains session IDs
- The slide about machines shows your computer's name. Check it before you share the image

`artifacts/` is ignored by Git.

## Limitations

- Amounts are what the tokens would cost at API prices, not what you paid on a subscription
- Cursor usage, deleted transcripts and models without a listed price are not in the amount, so the real total can be higher. Models without a price are listed when you run the command
- Rankings such as "Top 3%" compare your total across all tools with the distribution of T3 Code users that ships with T3 Code. Most of those users' numbers cover T3 Code only, so this is not a like-for-like comparison
- T3 Code groups Cursor and Grok Build into one family named Grok Build. Cursor usage therefore appears under that name
- Cursor inputs without a timestamp are not counted
- Prompts from a phone can be recognized only in T3 Code
- Only the history on this machine is counted
- T3 Code shows no Wrapped for fewer than 20 prompts. This tool draws images from one prompt up, so they can look sparse

## Relation to T3 Code

`vendor/t3code/` holds files from pingdotgg/t3code v0.1.18 (commit `54edf6af83e72fefa86c2977afdd762b9075101c`). `MANIFEST.json` lists the SHA-256 of each original and each copy, and a test checks that the files that decide the counting are identical to the originals.

Some sentences in the images were changed because the numbers cover every tool. The share card says "Coding Agent" where T3 Code shows its logo. Unlike in T3 Code, the height of each bar in the card's monthly chart shows the number of prompts. The full list is in [docs/copy-changes.md](docs/copy-changes.md) (in Japanese, with the English sentences).

## Development

```sh
bun run test
bun run typecheck
python3 -I scripts/check.py artifacts
```

`scripts/check.py` reads the Claude Code and Codex histories again without using this project's code, and compares the prompts and the amount per model. Run `bun run wrapped` first. Reading compressed Codex sessions needs `zstd`.

The sample images are made with `scripts/demo-report.ts`, `src/render/cli.ts` and `scripts/contact-sheet.ts`.

## License

- Code written for this project: MIT, Copyright (c) 2026 konaito ([LICENSE](LICENSE))
- `vendor/t3code/`, `src/ui/providerLogos.generated.json`, and the queries and name lookup copied into `src/collect/t3.ts` and `src/modelNames.ts`: MIT, Copyright (c) 2026 T3 Tools Inc. ([LICENSE.t3code](LICENSE.t3code))
- Packages contained in T3 Code's prebuilt bundle: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

Product names and logos belong to their owners and are not covered by these licenses.
