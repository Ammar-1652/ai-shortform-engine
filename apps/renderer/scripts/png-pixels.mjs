/**
 * Minimal, dependency-free PNG reader for determinism evidence.
 *
 * Only what Chrome's `Page.captureScreenshot` emits is supported: 8-bit
 * non-interlaced RGB (colour type 2) or RGBA (colour type 6). Anything else is
 * rejected rather than guessed at, because a silent mis-decode would turn a
 * pixel comparison into a meaningless pass.
 */

import { inflateSync } from "node:zlib";

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function decodePng(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8 || !buffer.subarray(0, 8).equals(SIGNATURE)) {
    throw new Error("determinism: frame is not a PNG");
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat = [];
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
  }
  if (width <= 0 || height <= 0) throw new Error("determinism: PNG has no dimensions");
  if (bitDepth !== 8) throw new Error(`determinism: unsupported PNG bit depth ${bitDepth}`);
  if (colorType !== 2 && colorType !== 6) {
    throw new Error(`determinism: unsupported PNG colour type ${colorType}`);
  }
  if (interlace !== 0) throw new Error("determinism: interlaced PNG is not supported");
  if (idat.length === 0) throw new Error("determinism: PNG has no image data");

  const channels = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  if (raw.length < height * (stride + 1)) {
    throw new Error("determinism: PNG pixel data is truncated");
  }
  const pixels = Buffer.alloc(width * height * 4);
  let previous = Buffer.alloc(stride);
  for (let row = 0; row < height; row += 1) {
    const filter = raw[row * (stride + 1)];
    const line = raw.subarray(row * (stride + 1) + 1, row * (stride + 1) + 1 + stride);
    const current = Buffer.alloc(stride);
    for (let index = 0; index < stride; index += 1) {
      const left = index >= channels ? current[index - channels] : 0;
      const up = previous[index];
      const upLeft = index >= channels ? previous[index - channels] : 0;
      let value = line[index];
      if (filter === 0) {
        value = line[index];
      } else if (filter === 1) {
        value = line[index] + left;
      } else if (filter === 2) {
        value = line[index] + up;
      } else if (filter === 3) {
        value = line[index] + ((left + up) >> 1);
      } else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        value = line[index] + (pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft);
      } else {
        throw new Error(`determinism: unsupported PNG filter ${filter}`);
      }
      current[index] = value & 0xff;
    }
    for (let column = 0; column < width; column += 1) {
      const source = column * channels;
      const target = (row * width + column) * 4;
      pixels[target] = current[source];
      pixels[target + 1] = current[source + 1];
      pixels[target + 2] = current[source + 2];
      pixels[target + 3] = channels === 4 ? current[source + 3] : 255;
    }
    previous = current;
  }
  return { width, height, pixels };
}

/**
 * Compare two decoded frames.
 *
 * Tolerance is justified by the environment, not chosen to make a test pass:
 * PNG is lossless and both frames come from the same Chrome build, but
 * `swangle` software GL can differ by a least-significant bit on anti-aliased
 * edges. A channel delta above 2, or a mean above 0.5, is a real difference.
 */
/** Crop a decoded image to a rectangle, for comparing one region of two renders. */
export function cropPixels(image, { x, y, width, height }) {
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || width < 1 || height < 1) {
    throw new Error("crop rectangle must be whole pixels inside the image");
  }
  if (x < 0 || y < 0 || x + width > image.width || y + height > image.height) {
    throw new Error("crop rectangle leaves the image");
  }
  const pixels = new Uint8Array(width * height * 4);
  for (let row = 0; row < height; row += 1) {
    const sourceStart = ((y + row) * image.width + x) * 4;
    pixels.set(image.pixels.subarray(sourceStart, sourceStart + width * 4), row * width * 4);
  }
  return { width, height, pixels };
}

export function comparePixels(left, right, options = {}) {
  const maxChannelDelta = options.maxChannelDelta ?? 2;
  const meanChannelDelta = options.meanChannelDelta ?? 0.5;
  if (left.width !== right.width || left.height !== right.height) {
    return { equal: false, reason: "dimensions differ", maxDelta: 255, meanDelta: 255 };
  }
  let maxDelta = 0;
  let total = 0;
  const pixelCount = left.width * left.height;
  for (let index = 0; index < pixelCount * 4; index += 1) {
    const delta = Math.abs(left.pixels[index] - right.pixels[index]);
    if (delta > maxDelta) maxDelta = delta;
    total += delta;
  }
  const meanDelta = total / (pixelCount * 4);
  return {
    equal: maxDelta <= maxChannelDelta && meanDelta <= meanChannelDelta,
    reason: maxDelta <= maxChannelDelta && meanDelta <= meanChannelDelta ? "within tolerance" : "pixels differ",
    maxDelta,
    meanDelta: Number(meanDelta.toFixed(4)),
  };
}

/** Fraction of pixels that differ from the frame's dominant colour by more than `threshold`. */
export function inkFraction(frame, threshold = 12) {
  const counts = new Map();
  for (let index = 0; index < frame.width * frame.height; index += 1) {
    const key = (frame.pixels[index * 4] << 16) | (frame.pixels[index * 4 + 1] << 8) | frame.pixels[index * 4 + 2];
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let dominant = 0;
  let dominantCount = -1;
  for (const [key, count] of counts) {
    if (count > dominantCount) {
      dominant = key;
      dominantCount = count;
    }
  }
  const base = [(dominant >> 16) & 0xff, (dominant >> 8) & 0xff, dominant & 0xff];
  let differing = 0;
  for (let index = 0; index < frame.width * frame.height; index += 1) {
    const red = Math.abs(frame.pixels[index * 4] - base[0]);
    const green = Math.abs(frame.pixels[index * 4 + 1] - base[1]);
    const blue = Math.abs(frame.pixels[index * 4 + 2] - base[2]);
    if (Math.max(red, green, blue) > threshold) differing += 1;
  }
  return differing / (frame.width * frame.height);
}
