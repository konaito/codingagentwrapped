import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { WRAPPED_FROM, WRAPPED_UNTIL } from "@t3tools/shared/wrappedEveryone";
import { collectEverything } from "./collect/index.ts";
import { thisMachine } from "./machine.ts";
import { loadRates } from "./rates.ts";
import { renderedLocales, renderWrapped } from "./render/index.ts";
import { launchBrowser } from "./render/story.ts";
import { buildReport } from "./report.ts";
import { UserError } from "./userError.ts";

const USAGE = `Coding Agent Wrapped

Usage: bun run wrapped [options]

  --out <dir>        output directory (default: artifacts)
  --locale <locale>  image language, repeatable (default: ja and en)
  --timezone <name>  time zone for days and hours (default: this machine's)
  --card-spend       show the amount at API prices on the share card,
                     instead of the most prompts in one thread
  --no-images        write the JSON files only
  --help             show this text`;

function readOptions() {
  try {
    return parseArgs({
      options: {
        out: { type: "string", default: "artifacts" },
        locale: { type: "string", multiple: true, default: ["ja", "en"] },
        timezone: { type: "string", default: Intl.DateTimeFormat().resolvedOptions().timeZone },
        "card-spend": { type: "boolean", default: false },
        "no-images": { type: "boolean", default: false },
        help: { type: "boolean", default: false },
      },
    }).values;
  } catch (error) {
    throw new UserError(`${(error as Error).message}\n\n${USAGE}`);
  }
}

function checkTimeZone(timeZone: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone });
  } catch {
    throw new UserError(`Unknown time zone: ${timeZone}. Use a name such as America/New_York.`);
  }
}

function checkLocales(locales: ReadonlyArray<string>) {
  const known = renderedLocales();
  const unknown = locales.find((locale) => !known.includes(locale));
  if (unknown !== undefined) throw new UserError(`Unknown locale: ${unknown}. Available: ${known.join(", ")}`);
}

async function main() {
  const options = readOptions();
  if (options.help) {
    console.log(USAGE);
    return;
  }
  checkTimeZone(options.timezone);
  if (!options["no-images"]) {
    checkLocales(options.locale);
    await (await launchBrowser()).close();
  }

  const out = resolve(options.out);
  mkdirSync(out, { recursive: true });
  const save = (name: string, value: unknown) => writeFileSync(join(out, name), JSON.stringify(value, null, 1));

  const everything = await collectEverything({
    home: homedir(),
    workDirectory: join(out, "cache"),
    log: console.log,
  });
  const rates = await loadRates(join(out, "cache/rates.json"));
  const { report, history, pricing, promptsByTool } = buildReport(everything, rates.table, options.timezone, thisMachine());

  save("report.json", report);
  save("history.json", history);
  save("breakdown.json", {
    ratesFetchedAt: rates.fetchedAt,
    promptsByTool,
    sources: Object.fromEntries(Object.entries(everything.sources).map(([name, { counts }]) => [name, counts])),
    pricing,
  });

  if (report.prompts === 0) {
    throw new UserError(
      [
        `No prompts found between ${WRAPPED_FROM} and ${WRAPPED_UNTIL}, so there is nothing to draw.`,
        `Looked under ${homedir()} for Claude Code, Codex, T3 Code, Grok Build, Antigravity, opencode and Cursor history.`,
        "If your history is elsewhere, set CLAUDE_CONFIG_DIR or CODEX_HOME.",
      ].join("\n"),
    );
  }
  console.log(`${report.prompts} prompts, ${report.since} to ${report.comparedTo}`);
  console.log(`  ${Object.entries(promptsByTool).map(([name, count]) => `${name} ${count}`).join(", ")}`);
  console.log(`$${report.spend?.totalUsd.toFixed(0) ?? 0} at API prices (price table fetched ${rates.fetchedAt})`);
  const unpriced = pricing.filter(({ isPriced }) => !isPriced);
  if (unpriced.length > 0) {
    const names = unpriced.map(({ model, tokens }) => `${model} (${(tokens / 1e6).toFixed(1)}M tokens)`);
    console.log(`Left out of the amount because no price is listed: ${names.join(", ")}`);
  }

  if (options["no-images"]) return;
  if (options["card-spend"] && !report.spend) {
    console.log("--card-spend had no effect: there is not enough spend to show");
  }
  for (const locale of options.locale) {
    const paths = await renderWrapped({
      report,
      outDir: join(out, "wrapped", locale),
      locale,
      timeZone: options.timezone,
      cardSpend: options["card-spend"],
    });
    console.log(`${locale}: ${paths.length} images\n${paths.join("\n")}`);
  }
}

try {
  await main();
} catch (error) {
  console.error(error instanceof UserError ? `error: ${error.message}` : error);
  process.exitCode = 1;
}
