import { describe, expect, it } from "vitest";
import {
  MAX_PHOTO_BYTES,
  MAX_PHOTO_SIDE,
  PHOTO_JPEG_QUALITY,
  fitWithinMaxSide,
  shouldKeepRawFile,
} from "./photo";

describe("client photo shrink helpers", () => {
  it("keeps the longest side at or under the max while preserving aspect ratio", () => {
    expect(fitWithinMaxSide(3200, 2400, MAX_PHOTO_SIDE)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithinMaxSide(800, 600, MAX_PHOTO_SIDE)).toEqual({ width: 800, height: 600 });
    expect(fitWithinMaxSide(1200, 2400, MAX_PHOTO_SIDE)).toEqual({ width: 800, height: 1600 });
  });

  it("falls back to the raw file only when it is already small enough", () => {
    expect(shouldKeepRawFile({ size: 200_000, type: "image/jpeg" })).toBe(true);
    expect(shouldKeepRawFile({ size: MAX_PHOTO_BYTES + 1, type: "image/jpeg" })).toBe(false);
    expect(shouldKeepRawFile({ size: 200_000, type: "image/heic" })).toBe(false);
  });

  it("uses the documented shrink targets", () => {
    expect(MAX_PHOTO_SIDE).toBe(1600);
    expect(PHOTO_JPEG_QUALITY).toBe(0.82);
    expect(MAX_PHOTO_BYTES).toBeLessThan(4 * 1024 * 1024);
  });
});
