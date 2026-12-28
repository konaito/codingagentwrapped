const STAMP =
  /<timestamp>\w+, (\w{3} \d{1,2}, \d{4}), (\d{1,2}:\d{2} [AP]M) \(UTC([+-]\d{1,2})(?::(\d{2}))?\)<\/timestamp>/u;

export function readCursorStamp(text: string): number | null {
  const match = STAMP.exec(text);
  if (!match) return null;
  const hours = Number(match[3]);
  const offset = `${hours < 0 ? "-" : "+"}${String(Math.abs(hours)).padStart(2, "0")}${match[4] ?? "00"}`;
  const at = Date.parse(`${match[1]} ${match[2]} GMT${offset}`);
  return Number.isFinite(at) ? at : null;
}
