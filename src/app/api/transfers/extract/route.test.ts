import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { transferExtractRateLimiter } from "@/lib/transferExtract";

const getProfileMock = vi.fn();
const createClientMock = vi.fn();
const createAdminClientMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  getProfile: getProfileMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
  createAdminClient: createAdminClientMock,
}));

const VALID_JPEG = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);

function makeReq(fd: FormData) {
  return new Request("http://localhost/api/transfers/extract", {
    method: "POST",
    body: fd,
  });
}

describe("POST /api/transfers/extract", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    transferExtractRateLimiter.reset();
    process.env.DEEPSEEK_API_KEY = "sk-test-key";
    getProfileMock.mockResolvedValue({
      id: "u-1",
      role: "kasir",
      outlet_id: "o-1",
    });
    createClientMock.mockResolvedValue({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn().mockResolvedValue({
              data: [
                {
                  id: "ba-1",
                  label: "BCA Tangsel",
                  bank_name: "BCA",
                  account_number: "1234567890",
                  account_holder: "PT Rajaklana",
                },
              ],
              error: null,
            }),
          })),
        })),
      })),
    });
    createAdminClientMock.mockReturnValue({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              limit: vi.fn().mockResolvedValue({ data: [], error: null }),
            })),
          })),
          ilike: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
        })),
      })),
    });
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
  });

  it("returns 401 when unauthenticated", async () => {
    getProfileMock.mockResolvedValueOnce(null);
    const { POST } = await import("./route");
    const res = await POST(makeReq(new FormData()));
    expect(res.status).toBe(401);
  });

  it("returns 503 when DEEPSEEK_API_KEY is missing", async () => {
    delete process.env.DEEPSEEK_API_KEY;
    const { POST } = await import("./route");
    const fd = new FormData();
    fd.set("transfer_file", new File([VALID_JPEG], "tf.jpg", { type: "image/jpeg" }));
    const res = await POST(makeReq(fd));
    expect(res.status).toBe(503);
  });

  it("rejects empty request and spoofed image before calling DeepSeek", async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy;
    const { POST } = await import("./route");

    expect((await POST(makeReq(new FormData()))).status).toBe(400);

    const fd = new FormData();
    fd.set(
      "transfer_file",
      new File(["<script>bad()</script>"], "fake.jpg", { type: "image/jpeg" }),
    );
    expect((await POST(makeReq(fd))).status).toBe(400);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("extracts dual photos and flags duplicate photo & reference safely", async () => {
    createAdminClientMock.mockReturnValueOnce({
      from: vi.fn((table: string) => {
        if (table === "transfer_proof_files") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                eq: vi.fn(() => ({
                  limit: vi.fn().mockResolvedValue({ data: [{ id: "dup-file" }], error: null }),
                })),
              })),
            })),
          };
        }
        return {
          select: vi.fn(() => ({
            ilike: vi.fn(() => ({
              limit: vi.fn().mockResolvedValue({ data: [{ id: "dup-ref" }], error: null }),
            })),
          })),
        };
      }),
    });

    const fetchSpy = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  transfer_amount: 120000,
                  transfer_date: "2026-12-30",
                  transfer_time: "10:15",
                  sender_name: "Budi",
                  sender_bank: "BCA",
                  reference_number: "REF-DUP",
                  bank_account_id: "ba-1",
                  receipt_number: "POS-11",
                  order_amount: 100000,
                  shipping_fee: 20000,
                  actual_shipping_fee: 17500,
                  courier_name: "Paxel",
                  tracking_number: "PX-991",
                  order_source_hint: "whatsapp",
                  receipt_items: [
                    { name: "Abon Sapi", qty: 2, unit_price: 50000, subtotal: 100000 },
                  ],
                  confidence: 0.94,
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
    fd.set("transfer_file", new File([VALID_JPEG], "tf.jpg", { type: "image/jpeg" }));
    fd.set("receipt_file", new File([VALID_JPEG], "struk.jpg", { type: "image/jpeg" }));
    fd.set("shipping_file", new File([VALID_JPEG], "resi.jpg", { type: "image/jpeg" }));

    const res = await POST(makeReq(fd));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.extracted.transfer_amount).toBe(120000);
    expect(body.extracted.actual_shipping_fee).toBe(17500);
    expect(body.extracted.courier_name).toBe("Paxel");
    expect(body.extracted.tracking_number).toBe("PX-991");
    expect(body.extracted.receipt_items).toHaveLength(1);
    const reqBody = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body ?? "{}"));
    const userMsg = reqBody.messages?.[1];
    expect(
      userMsg?.content?.filter((p: { type: string }) => p.type === "image_url"),
    ).toHaveLength(3);
    expect(body.duplicateWarning).toMatchObject({
      duplicatePhoto: true,
      duplicateRef: true,
    });
  });
});
