import { describe, expect, it } from "vitest";
import { detectImageMimeFromBytes } from "./imageMagicBytes";

describe("detectImageMimeFromBytes", () => {
  it("detects valid JPEG, PNG, and WebP signatures", () => {
    expect(
      detectImageMimeFromBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00])),
    ).toBe("image/jpeg");

    expect(
      detectImageMimeFromBytes(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
      ),
    ).toBe("image/png");

    expect(
      detectImageMimeFromBytes(
        new Uint8Array([
          0x52, 0x49, 0x46, 0x46, // RIFF
          0x24, 0x00, 0x00, 0x00, // size
          0x57, 0x45, 0x42, 0x50, // WEBP
        ]),
      ),
    ).toBe("image/webp");
  });

  it("rejects empty, truncated, text, HTML, SVG, PDF, and non-WebP RIFF bytes", () => {
    const enc = new TextEncoder();
    expect(detectImageMimeFromBytes(new Uint8Array([]))).toBeNull();
    expect(detectImageMimeFromBytes(new Uint8Array([0xff, 0xd8]))).toBeNull();
    expect(detectImageMimeFromBytes(enc.encode("<html><body>x</body></html>"))).toBeNull();
    expect(detectImageMimeFromBytes(enc.encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toBeNull();
    expect(detectImageMimeFromBytes(enc.encode("%PDF-1.7"))).toBeNull();
    expect(
      detectImageMimeFromBytes(
        new Uint8Array([
          0x52, 0x49, 0x46, 0x46, // RIFF
          0x24, 0x00, 0x00, 0x00,
          0x57, 0x41, 0x56, 0x45, // WAVE
        ]),
      ),
    ).toBeNull();
  });
});
