export type DecodedPng = { width: number; height: number; pixels: Buffer };
export function decodePng(buffer: Buffer): DecodedPng;
export function comparePixels(
  left: DecodedPng,
  right: DecodedPng,
  options?: { maxChannelDelta?: number; meanChannelDelta?: number },
): { equal: boolean; reason: string; maxDelta: number; meanDelta: number };
export function inkFraction(frame: DecodedPng, threshold?: number): number;
