import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EXTRACT_RATE_LIMIT_MAX,
  campaignExtractRateLimiter,
} from "@/lib/campaignExtract";

const getProfileMock = vi.fn();
const getCachedMerchantOptionsMock = vi.fn();
const createClientMock = vi.fn();
const createAdminClientMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  getProfile: getProfileMock,
}));

vi.mock("@/lib/mastersCache", () => ({
  getCachedMerchantOptions: getCachedMerchantOptionsMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
  createAdminClient: createAdminClientMock,
}));

const VALID_JPEG_BYTES = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);

const EXISTING_ID = "6f865d1b-e31e-4fa4-bad2-bc5690d1c532";
const EXISTING_ID_2 = "7a965d1b-e31e-4fa4-bad2-bc5690d1c533";

function makeReq(formData: FormData) {
  return new Request("http://localhost/api/campaigns/extract", {
    method: "POST",
    body: formData,
  });
}

function makeValidJpegFile(name = "promo.jpg") {
  return new File([VALID_JPEG_BYTES], name, { type: "image/jpeg" });
}

describe("POST /api/campaigns/extract", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    campaignExtractRateLimiter.reset();
    process.env.DEEPSEEK_API_KEY = "sk-test-secret-key";
    delete process.env.DEEPSEEK_VISION_MODEL;
    delete process.env.DEEPSEEK_BASE_URL;
    getProfileMock.mockResolvedValue({
      id: "u-1",
      role: "kasir",
      outlet_id: "o-1",
    });
    getCachedMerchantOptionsMock.mockResolvedValue({
      data: [
        { id: "m-gofood", name: "GoFood" },
        { id: "m-grabfood", name: "GrabFood" },
      ],
    });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
  });

  it("returns 401 when unauthenticated", async () => {
    getProfileMock.mockResolvedValueOnce(null);
    const { POST } = await import("./route");
    const fd = new FormData();
    fd.append("files", makeValidJpegFile());
    const res = await POST(makeReq(fd));
    expect(res.status).toBe(401);
  });

  it("returns 503 when DEEPSEEK_API_KEY is missing", async () => {
    delete process.env.DEEPSEEK_API_KEY;
    const { POST } = await import("./route");
    const fd = new FormData();
    fd.append("files", makeValidJpegFile());
    const res = await POST(makeReq(fd));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toContain("DEEPSEEK_API_KEY");
  });

  it("returns 400 when neither files nor existing_screenshot_ids are provided", async () => {
    const { POST } = await import("./route");
    const fd = new FormData();
    const res = await POST(makeReq(fd));
    expect(res.status).toBe(400);
  });

  it("returns 400 when total images exceed MAX_CAMPAIGN_SCREENSHOTS (3)", async () => {
    const { POST } = await import("./route");
    const fd = new FormData();
    fd.append("files", makeValidJpegFile("1.jpg"));
    fd.append("files", makeValidJpegFile("2.jpg"));
    fd.append("files", makeValidJpegFile("3.jpg"));
    fd.append("files", makeValidJpegFile("4.jpg"));
    const res = await POST(makeReq(fd));
    expect(res.status).toBe(400);
  });

  it("rejects spoofed .jpg file containing HTML bytes before calling DeepSeek", async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy;
    const { POST } = await import("./route");
    const fd = new FormData();
    fd.append(
      "files",
      new File(["<html><script>alert(1)</script></html>"], "fake.jpg", {
        type: "image/jpeg",
      }),
    );

    const res = await POST(makeReq(fd));
    expect(res.status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("returns 404 when existing_screenshot_ids cannot be found under RLS", async () => {
    const inMock = vi.fn().mockResolvedValue({ data: [], error: null });
    const selectMock = vi.fn(() => ({ in: inMock }));
    createClientMock.mockResolvedValueOnce({
      from: vi.fn(() => ({ select: selectMock })),
    });

    const { POST } = await import("./route");
    const fd = new FormData();
    fd.append("existing_screenshot_ids", EXISTING_ID);
    const res = await POST(makeReq(fd));
    expect(res.status).toBe(404);
  });

  it("extracts structured campaign data via DeepSeek vision endpoint", async () => {
    const fetchSpy = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  merchant_id: "m-gofood",
                  merchant_name_detected: "GoBiz",
                  title: "Diskon Spesial 30%",
                  promo_category: "discount",
                  promo_scheme: "Diskon 30% maks 20rb",
                  start_date: "2026-12-28",
                  end_date: "2027-01-04",
                  offer_deadline: null,
                  notes: "Min. belanja Rp50.000",
                  confidence: "high",
                  warning: null,
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    globalThis.fetch = fetchSpy;

    const { POST } = await import("./route");
    const fd = new FormData();
    fd.set("entry_type", "active_campaign");
    fd.append("files", makeValidJpegFile());

    const res = await POST(makeReq(fd));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("https://api.deepseek.com/chat/completions");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer sk-test-secret-key");

    const payload = JSON.parse(String(init.body));
    expect(payload.model).toBe("deepseek-flash");
    expect(payload.response_format).toEqual({ type: "json_object" });
    expect(payload.messages[1].content[1].image_url.url).toMatch(
      /^data:image\/jpeg;base64,/,
    );

    const body = await res.json();
    expect(body).toEqual({
      ok: true,
      model: "deepseek-flash",
      extracted: {
        merchant_id: "m-gofood",
        merchant_name_detected: "GoBiz",
        title: "Diskon Spesial 30%",
        promo_category: "discount",
        promo_scheme: "Diskon 30% maks 20rb",
        start_date: "2026-12-28",
        end_date: "2027-01-04",
        offer_deadline: null,
        notes: "Min. belanja Rp50.000",
        confidence: "high",
        warning: null,
      },
    });
  });

  it("maps upstream DeepSeek 401/402/429 and timeout errors safely", async () => {
    const { POST } = await import("./route");

    // 401 -> 502 without leaking key
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response("Unauthorized sk-test-secret-key", { status: 401 }),
    );
    let fd = new FormData();
    fd.append("files", makeValidJpegFile());
    let res = await POST(makeReq(fd));
    expect(res.status).toBe(502);
    let body = await res.json();
    expect(body.error).toContain("DEEPSEEK_API_KEY");
    expect(body.error).not.toContain("sk-test-secret-key");

    // 402 -> 502 insufficient balance
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response("Insufficient Balance", { status: 402 }),
    );
    fd = new FormData();
    fd.append("files", makeValidJpegFile());
    res = await POST(makeReq(fd));
    expect(res.status).toBe(502);
    body = await res.json();
    expect(body.error.toLowerCase()).toMatch(/saldo|kuota/);

    // 429 -> 429 rate limited
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response("Rate limited", { status: 429 }),
    );
    fd = new FormData();
    fd.append("files", makeValidJpegFile());
    res = await POST(makeReq(fd));
    expect(res.status).toBe(429);
    body = await res.json();
    expect(body.error.toLowerCase()).toContain("penuh");

    // TimeoutError -> 504
    const timeoutErr = new Error("The operation timed out");
    timeoutErr.name = "TimeoutError";
    globalThis.fetch = vi.fn().mockRejectedValueOnce(timeoutErr);
    fd = new FormData();
    fd.append("files", makeValidJpegFile());
    res = await POST(makeReq(fd));
    expect(res.status).toBe(504);
    body = await res.json();
    expect(body.error.toLowerCase()).toContain("waktu");

    // 400 -> 502 friendly message
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response("Invalid image", { status: 400 }),
    );
    fd = new FormData();
    fd.append("files", makeValidJpegFile());
    res = await POST(makeReq(fd));
    expect(res.status).toBe(502);
    body = await res.json();
    expect(body.error.toLowerCase()).toContain("ditolak");
  });

  it("rate limits repeated extraction requests per user with 429 and Retry-After", async () => {
    const fetchSpy = vi.fn().mockImplementation(async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ title: "OK" }) } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    globalThis.fetch = fetchSpy;
    const { POST } = await import("./route");

    for (let i = 0; i < EXTRACT_RATE_LIMIT_MAX; i++) {
      const fd = new FormData();
      fd.append("files", makeValidJpegFile());
      const res = await POST(makeReq(fd));
      expect(res.status).toBe(200);
    }

    const fd = new FormData();
    fd.append("files", makeValidJpegFile());
    const blocked = await POST(makeReq(fd));
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);
    expect(fetchSpy).toHaveBeenCalledTimes(EXTRACT_RATE_LIMIT_MAX);
  });

  it("rejects combined uploaded images exceeding 4 MB before calling DeepSeek", async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy;
    const { POST } = await import("./route");

    const bigPayload = new Uint8Array(2.2 * 1024 * 1024);
    bigPayload.set(VALID_JPEG_BYTES, 0);

    const fd = new FormData();
    fd.append("files", new File([bigPayload], "a.jpg", { type: "image/jpeg" }));
    fd.append("files", new File([bigPayload], "b.jpg", { type: "image/jpeg" }));
    const res = await POST(makeReq(fd));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain("4 MB");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("downloads multiple existing screenshots in parallel and enforces total size cap", async () => {
    const inMock = vi.fn().mockResolvedValue({
      data: [
        { id: EXISTING_ID, storage_path: "o-1/c-1/a.jpg" },
        { id: EXISTING_ID_2, storage_path: "o-1/c-1/b.jpg" },
      ],
      error: null,
    });
    const selectMock = vi.fn(() => ({ in: inMock }));
    createClientMock.mockResolvedValueOnce({
      from: vi.fn(() => ({ select: selectMock })),
    });

    const downloadMock = vi
      .fn()
      .mockResolvedValueOnce({
        data: new Blob([VALID_JPEG_BYTES], { type: "image/jpeg" }),
        error: null,
      })
      .mockResolvedValueOnce({
        data: new Blob([VALID_JPEG_BYTES], { type: "image/jpeg" }),
        error: null,
      });
    createAdminClientMock.mockReturnValueOnce({
      storage: { from: vi.fn(() => ({ download: downloadMock })) },
    });

    const fetchSpy = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ title: "Dual" }) } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    globalThis.fetch = fetchSpy;

    const { POST } = await import("./route");
    const fd = new FormData();
    fd.append("existing_screenshot_ids", EXISTING_ID);
    fd.append("existing_screenshot_ids", EXISTING_ID_2);

    const res = await POST(makeReq(fd));
    expect(res.status).toBe(200);
    expect(downloadMock).toHaveBeenCalledTimes(2);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Reject stored screenshot exceeding 4 MB total cap
    const hugeStored = new Uint8Array(4.2 * 1024 * 1024);
    hugeStored.set(VALID_JPEG_BYTES, 0);
    createClientMock.mockResolvedValueOnce({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          in: vi.fn().mockResolvedValue({
            data: [{ id: EXISTING_ID, storage_path: "o-1/c-1/huge.jpg" }],
            error: null,
          }),
        })),
      })),
    });
    createAdminClientMock.mockReturnValueOnce({
      storage: {
        from: vi.fn(() => ({
          download: vi.fn().mockResolvedValueOnce({
            data: new Blob([hugeStored], { type: "image/jpeg" }),
            error: null,
          }),
        })),
      },
    });
    const fdTooBig = new FormData();
    fdTooBig.append("existing_screenshot_ids", EXISTING_ID);
    const resTooBig = await POST(makeReq(fdTooBig));
    expect(resTooBig.status).toBe(400);
    const bodyTooBig = await resTooBig.json();
    expect(bodyTooBig.error).toContain("4 MB");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
