export const normalize = (text: string) => text.replace(/\s+/gu, "");

const PREFIX_LENGTH = 12;

export function fnv1a(text: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const byte of Buffer.from(text)) {
    hash ^= BigInt(byte);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString(36);
}

export const prefixHash = (text: string) => fnv1a(normalize(text).slice(0, PREFIX_LENGTH));

const RELAY_HEADER =
  /^\s*(?:\[Image #\d+\]\s*)*(?:<pasted_content[^>]*>\s*)?from (local|(?:agent|ccn):\S*) via (\S+)[^\S\n]*\n?/u;

export interface RelayHeader {
  readonly sender: "local" | "agent" | null;
  readonly via: string | null;
  readonly body: string;
}

export function readRelayHeader(text: string): RelayHeader {
  const match = RELAY_HEADER.exec(text);
  if (!match) return { sender: null, via: null, body: text };
  return {
    sender: match[1] === "local" ? "local" : "agent",
    via: match[2]!,
    body: text.slice(match[0].length),
  };
}
