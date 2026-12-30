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

const FILE_ID = "11111111-1111-4111-8111-111111111111";

describe("GET /api/transfers/files/[fileId]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    getProfileMock.mockResolvedValueOnce(null);
    const { GET } = await import("./route");
    const res = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ fileId: FILE_ID }),
    });
    expect(res.status).toBe(401);
  });

  it("returns 400 for invalid UUID", async () => {
    getProfileMock.mockResolvedValueOnce({ id: "u-1", role: "kasir", outlet_id: "o-1" });
    const { GET } = await import("./route");
    const res = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ fileId: "bad-id" }),
    });
    expect(res.status).toBe(400);
  });

  it("streams private file with security headers when accessible", async () => {
    getProfileMock.mockResolvedValueOnce({ id: "u-1", role: "kasir", outlet_id: "o-1" });
    createClientMock.mockResolvedValueOnce({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn().mockResolvedValueOnce({
              data: {
                id: FILE_ID,
                storage_path: "o-1/p-1/tf.jpg",
                mime_type: "image/jpeg",
                file_name: "tf.jpg",
              },
              error: null,
            }),
          })),
        })),
      })),
    });
    createAdminClientMock.mockReturnValueOnce({
      storage: {
        from: vi.fn(() => ({
          download: vi.fn().mockResolvedValueOnce({
            data: new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }),
            error: null,
          }),
        })),
      },
    });

    const { GET } = await import("./route");
    const res = await GET(new Request("http://localhost"), {
      params: Promise.resolve({ fileId: FILE_ID }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe(
      "private, max-age=2592000, immutable",
    );
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
  });
});
