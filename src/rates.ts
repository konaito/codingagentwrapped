import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { UserError } from "./userError.ts";
import { parseRateTable, type RateTable } from "../vendor/t3code/apps/server/src/usage/usagePricing.ts";

const LITELLM_RATES_URL =
  "https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json";
const DAY_MS = 86_400_000;

export interface Rates {
  readonly table: RateTable;
  readonly fetchedAt: string;
}

/** 本家と同じ LiteLLM の公開の単価表。取れないときは前に取った表を使う。 */
export async function loadRates(cachePath: string): Promise<Rates> {
  const held = existsSync(cachePath)
    ? (JSON.parse(readFileSync(cachePath, "utf8")) as { fetchedAt: string; document: unknown })
    : null;
  if (held && Date.now() - Date.parse(held.fetchedAt) < DAY_MS) {
    return { table: parseRateTable(held.document), fetchedAt: held.fetchedAt };
  }
  try {
    const response = await fetch(LITELLM_RATES_URL, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const document: unknown = await response.json();
    const table = parseRateTable(document);
    if (table.size === 0) throw new Error("the table has no prices");
    const fetchedAt = new Date().toISOString();
    mkdirSync(dirname(cachePath), { recursive: true });
    writeFileSync(cachePath, JSON.stringify({ fetchedAt, document }));
    return { table, fetchedAt };
  } catch (error) {
    if (held) return { table: parseRateTable(held.document), fetchedAt: held.fetchedAt };
    throw new UserError(`Could not fetch the LiteLLM price table (${LITELLM_RATES_URL}): ${String(error)}`);
  }
}
