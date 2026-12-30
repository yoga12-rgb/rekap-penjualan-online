import { beforeEach, describe, expect, it, vi } from "vitest";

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

const PROOF_ID = "11111111-1111-4111-8111-111111111111";
const VALID_JPEG = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);

function makeReq(fd: FormData) {
  return new Request("http://localhost/api/transfers/files", {
    method: "POST",
    body: fd,
  });
}

describe("POST /api/transfers/files", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    getProfileMock.mockResolvedValueOnce(null);
    const { POST } = await import("./route");
    const res = await POST(makeReq(new FormData()));
    expect(res.status).toBe(401);
  });

  it("rejects spoofed image bytes before touching DB", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "u-1",
      role: "kasir",
      outlet_id: "o-1",
    });
    const { POST } = await import("./route");
    const fd = new FormData();
    fd.set("transfer_proof_id", PROOF_ID);
    fd.set(
      "transfer_file",
      new File(["<html>nope</html>"], "tf.jpg", { type: "image/jpeg" }),
    );
    const res = await POST(makeReq(fd));
    expect(res.status).toBe(400);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("blocks kasir from replacing photos on verified transfer proofs (403)", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "u-kasir",
      role: "kasir",
      outlet_id: "o-1",
    });
    createClientMock.mockResolvedValueOnce({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn().mockResolvedValueOnce({
              data: { id: PROOF_ID, outlet_id: "o-1", status: "verified" },
              error: null,
            }),
          })),
        })),
      })),
    });

    const { POST } = await import("./route");
    const fd = new FormData();
    fd.set("transfer_proof_id", PROOF_ID);
    fd.set("transfer_file", new File([VALID_JPEG], "tf.jpg", { type: "image/jpeg" }));
    const res = await POST(makeReq(fd));
    expect(res.status).toBe(403);
    expect(createAdminClientMock).not.toHaveBeenCalled();
  });

  it("uploads valid shipping_file as shipping_receipt without triggering duplicatePhoto", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "u-kasir",
      role: "kasir",
      outlet_id: "o-1",
    });
    const insertMock = vi.fn(() => ({
      select: vi.fn(() => ({
        single: vi.fn().mockResolvedValueOnce({
          data: { id: "f-ship", file_kind: "shipping_receipt" },
          error: null,
        }),
      })),
    }));
    createClientMock.mockResolvedValueOnce({
      from: vi.fn((table: string) => {
        if (table === "transfer_proofs") {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValueOnce({
                  data: { id: PROOF_ID, outlet_id: "o-1", status: "pending" },
                  error: null,
                }),
              })),
            })),
          };
        }
        return {
          select: vi.fn(() => ({
            eq: vi.fn().mockResolvedValueOnce({ data: [], error: null }),
          })),
          insert: insertMock,
        };
      }),
    });
    const uploadMock = vi.fn().mockResolvedValueOnce({ error: null });
    const adminFromMock = vi.fn();
    createAdminClientMock.mockReturnValueOnce({
      storage: {
        getBucket: vi.fn().mockResolvedValueOnce({ data: { id: "transfer-proof-files" }, error: null }),
        from: vi.fn(() => ({ upload: uploadMock, remove: vi.fn().mockResolvedValue({}) })),
      },
      from: adminFromMock,
    });

    const { POST } = await import("./route");
    const fd = new FormData();
    fd.set("transfer_proof_id", PROOF_ID);
    fd.set("shipping_file", new File([VALID_JPEG], "resi.jpg", { type: "image/jpeg" }));

    const res = await POST(makeReq(fd));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.duplicatePhoto).toBe(false);
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({ file_kind: "shipping_receipt" }),
    );
    expect(adminFromMock).not.toHaveBeenCalled();
  });
});
