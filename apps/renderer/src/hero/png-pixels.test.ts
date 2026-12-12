import { describe, expect, it } from "vitest";
import { deflateSync } from "node:zlib";

import { comparePixels, decodePng, inkFraction } from "../../scripts/png-pixels.mjs";

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** Build a real 8-bit RGB PNG: rows of [r,g,b] pixels, filter 0. */
function encodePng(width: number, height: number, rows: number[][][]): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const raw: number[] = [];
  for (const row of rows) {
    raw.push(0);
    for (const pixel of row) raw.push(pixel[0] ?? 0, pixel[1] ?? 0, pixel[2] ?? 0);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.from(raw))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

describe("determinism pixel evidence", () => {
  const red: number[][] = [[255, 0, 0], [255, 0, 0]];
  const blue: number[][] = [[0, 0, 255], [0, 0, 255]];
  const frame = encodePng(2, 2, [red, blue]);

  it("decodes a PNG to RGBA pixels", () => {
    const decoded = decodePng(frame);
    expect(decoded.width).toBe(2);
    expect(decoded.height).toBe(2);
    expect([...decoded.pixels.subarray(0, 4)]).toEqual([255, 0, 0, 255]);
    expect([...decoded.pixels.subarray(4, 8)]).toEqual([255, 0, 0, 255]);
    expect([...decoded.pixels.subarray(8, 12)]).toEqual([0, 0, 255, 255]);
  });

  it("reports identical frames as equal and rejects a one-bit change outside tolerance", () => {
    const again = decodePng(frame);
    const first = decodePng(frame);
    expect(comparePixels(first, again).equal).toBe(true);

    const altered = Buffer.from(frame);
    // Re-encode with one channel moved by 3, above the documented tolerance of 2.
    const changed = decodePng(
      encodePng(2, 2, [
        [
          [252, 0, 0],
          [255, 0, 0],
        ],
        [blue[0] ?? [], blue[1] ?? []],
      ]),
    );
    const result = comparePixels(first, changed);
    expect(result.equal).toBe(false);
    expect(result.maxDelta).toBe(3);
    expect(altered.length).toBeGreaterThan(0);
  });

  it("measures how much of the frame is not background", () => {
    expect(inkFraction(decodePng(frame))).toBeCloseTo(0.5, 5);
  });

  it("rejects a non-PNG payload instead of guessing", () => {
    expect(() => decodePng(Buffer.from("not a png"))).toThrow(/not a PNG/);
  });
});
