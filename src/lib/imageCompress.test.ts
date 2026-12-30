import { describe, expect, it, vi } from "vitest";
import {
  COMPRESSION_STEPS,
  TARGET_COMPRESSED_BYTES,
  computeTargetDimensions,
  runAdaptiveCompression,
} from "./imageCompress";

function makeBlob(sizeBytes: number, type: string): Blob {
  return new Blob([new Uint8Array(sizeBytes)], { type });
}

describe("imageCompress helpers", () => {
  it("keeps receipt-friendly dimensions >= 1024px across all compression steps", () => {
    expect(TARGET_COMPRESSED_BYTES).toBe(140 * 1024);
    expect(COMPRESSION_STEPS.length).toBeGreaterThanOrEqual(4);
    for (const step of COMPRESSION_STEPS) {
      expect(step.maxDimension).toBeGreaterThanOrEqual(1024);
      expect(step.quality).toBeGreaterThan(0);
      expect(step.quality).toBeLessThanOrEqual(1);
    }
  });

  it("computes aspect-ratio-safe dimensions without upscaling smaller images", () => {
    expect(computeTargetDimensions(800, 600, 1280)).toEqual({
      width: 800,
      height: 600,
    });
    expect(computeTargetDimensions(2560, 1920, 1280)).toEqual({
      width: 1280,
      height: 960,
    });
    expect(computeTargetDimensions(1200, 3000, 1280)).toEqual({
      width: 512,
      height: 1280,
    });
  });

  it("stops on the first WebP step when already within target bytes", async () => {
    const encode = vi
      .fn()
      .mockResolvedValueOnce(makeBlob(95 * 1024, "image/webp"));

    const result = await runAdaptiveCompression(encode);
    expect(encode).toHaveBeenCalledTimes(1);
    expect(encode).toHaveBeenCalledWith(COMPRESSION_STEPS[0], "image/webp");
    expect(result.mime).toBe("image/webp");
    expect(result.blob.size).toBe(95 * 1024);
  });

  it("steps down quality/dimensions until size fits target bytes", async () => {
    const encode = vi
      .fn()
      .mockResolvedValueOnce(makeBlob(260 * 1024, "image/webp"))
      .mockResolvedValueOnce(makeBlob(185 * 1024, "image/webp"))
      .mockResolvedValueOnce(makeBlob(125 * 1024, "image/webp"));

    const result = await runAdaptiveCompression(encode);
    expect(encode).toHaveBeenCalledTimes(3);
    expect(encode).toHaveBeenNthCalledWith(1, COMPRESSION_STEPS[0], "image/webp");
    expect(encode).toHaveBeenNthCalledWith(2, COMPRESSION_STEPS[1], "image/webp");
    expect(encode).toHaveBeenNthCalledWith(3, COMPRESSION_STEPS[2], "image/webp");
    expect(result.mime).toBe("image/webp");
    expect(result.blob.size).toBe(125 * 1024);
  });

  it("falls back to JPEG when WebP is unsupported or silently returns PNG", async () => {
    const encodePngFallback = vi
      .fn()
      .mockResolvedValueOnce(makeBlob(400 * 1024, "image/png"))
      .mockResolvedValueOnce(makeBlob(110 * 1024, "image/jpeg"));

    const res1 = await runAdaptiveCompression(encodePngFallback);
    expect(encodePngFallback).toHaveBeenCalledTimes(2);
    expect(encodePngFallback).toHaveBeenNthCalledWith(
      1,
      COMPRESSION_STEPS[0],
      "image/webp",
    );
    expect(encodePngFallback).toHaveBeenNthCalledWith(
      2,
      COMPRESSION_STEPS[0],
      "image/jpeg",
    );
    expect(res1.mime).toBe("image/jpeg");
    expect(res1.blob.size).toBe(110 * 1024);

    const encodeNull = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(makeBlob(200 * 1024, "image/jpeg"))
      .mockResolvedValueOnce(makeBlob(130 * 1024, "image/jpeg"));

    const res2 = await runAdaptiveCompression(encodeNull);
    expect(encodeNull).toHaveBeenNthCalledWith(
      3,
      COMPRESSION_STEPS[1],
      "image/jpeg",
    );
    expect(res2.mime).toBe("image/jpeg");
    expect(res2.blob.size).toBe(130 * 1024);
  });

  it("returns the smallest candidate if all steps remain above target bytes", async () => {
    const encode = vi
      .fn()
      .mockResolvedValueOnce(makeBlob(310 * 1024, "image/webp"))
      .mockResolvedValueOnce(makeBlob(240 * 1024, "image/webp"))
      .mockResolvedValueOnce(makeBlob(180 * 1024, "image/webp"))
      .mockResolvedValueOnce(makeBlob(195 * 1024, "image/webp"));

    const result = await runAdaptiveCompression(encode);
    expect(encode).toHaveBeenCalledTimes(COMPRESSION_STEPS.length);
    expect(result.mime).toBe("image/webp");
    expect(result.blob.size).toBe(180 * 1024);
  });
});
