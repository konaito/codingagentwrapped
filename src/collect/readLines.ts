import { createReadStream } from "node:fs";
import { createZstdDecompress } from "node:zlib";

const NEWLINE = 0x0a;

export async function readLines(
  path: string,
  wants: (line: Buffer) => boolean,
  add: (line: string) => void,
): Promise<void> {
  const file = createReadStream(path, { highWaterMark: 4 * 1024 * 1024 });
  const stream = path.endsWith(".zst") ? file.pipe(createZstdDecompress()) : file;
  if (stream !== file) file.on("error", (error) => stream.destroy(error));
  let held: Buffer[] = [];
  const take = (line: Buffer) => {
    if (line.length > 1 && wants(line)) add(line.toString("utf8"));
  };
  for await (const chunk of stream as AsyncIterable<Buffer>) {
    let from = 0;
    for (let at = chunk.indexOf(NEWLINE); at >= 0; at = chunk.indexOf(NEWLINE, from)) {
      const piece = chunk.subarray(from, at);
      if (held.length > 0) {
        held.push(piece);
        take(Buffer.concat(held));
        held = [];
      } else take(piece);
      from = at + 1;
    }
    if (from < chunk.length) held.push(Buffer.from(chunk.subarray(from)));
  }
  if (held.length > 0) take(Buffer.concat(held));
}
