import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_EXPORT_HEADERS, MAX_EXPORT_ROWS } from "@/lib/exportSecurity";

const getProfileMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  getProfile: getProfileMock,
}));

function makeReq(body: unknown) {
  return new Request("http://localhost/api/dashboard/export", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/dashboard/export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    getProfileMock.mockResolvedValueOnce(null);
    const { POST } = await import("./route");
    const res = await POST(
      makeReq({ headers: ["Tanggal"], rows: [["2026-12-01"]] }),
    );
    expect(res.status).toBe(401);
  });

  it("returns 400 for invalid or oversized payloads", async () => {
    getProfileMock.mockResolvedValue({
      id: "u-1",
      role: "super_admin",
      outlet_id: null,
    });
    const { POST } = await import("./route");

    const emptyHeadersRes = await POST(makeReq({ headers: [], rows: [] }));
    expect(emptyHeadersRes.status).toBe(400);

    const tooManyHeadersRes = await POST(
      makeReq({
        headers: Array.from({ length: MAX_EXPORT_HEADERS + 1 }, (_, i) => `H${i}`),
        rows: [],
      }),
    );
    expect(tooManyHeadersRes.status).toBe(400);

    const tooManyRowsRes = await POST(
      makeReq({
        headers: ["Col"],
        rows: Array.from({ length: MAX_EXPORT_ROWS + 1 }, () => ["x"]),
      }),
    );
    expect(tooManyRowsRes.status).toBe(400);
  });

  it("sanitizes filename against CRLF/quote injection and sets security headers", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "u-1",
      role: "super_admin",
      outlet_id: null,
    });
    const { POST } = await import("./route");
    const res = await POST(
      makeReq({
        headers: ["Outlet", "Total"],
        rows: [["=SUM(A1:A2)", 15000]],
        filename: 'laporan"\r\nX-Evil: 1.csv',
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toBe(
      'attachment; filename="laporan_X-Evil_1.xlsx"',
    );
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Content-Type")).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(bytes.byteLength).toBeGreaterThan(0);
    // XLSX is a ZIP file starting with PK\x03\x04
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
  });
});
