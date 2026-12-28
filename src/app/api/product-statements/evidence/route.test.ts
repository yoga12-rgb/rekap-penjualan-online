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

const STATEMENT_ID = "6f865d1b-e31e-4fa4-bad2-bc5690d1c532";

function makeUploadReq(formData: FormData) {
  return new Request("http://localhost/api/product-statements/evidence", {
    method: "POST",
    body: formData,
  });
}

describe("POST /api/product-statements/evidence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    getProfileMock.mockResolvedValueOnce(null);
    const { POST } = await import("./route");
    const fd = new FormData();
    fd.set("statement_id", STATEMENT_ID);
    const res = await POST(makeUploadReq(fd));
    expect(res.status).toBe(401);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("returns 400 when statement_id is invalid UUID", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "u-1",
      role: "super_admin",
      outlet_id: null,
    });
    const { POST } = await import("./route");
    const fd = new FormData();
    fd.set("statement_id", "not-a-uuid");
    const res = await POST(makeUploadReq(fd));
    expect(res.status).toBe(400);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("rejects spoofed .jpg files containing HTML/text bytes before touching Storage", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "u-1",
      role: "super_admin",
      outlet_id: null,
    });
    const { POST } = await import("./route");
    const fd = new FormData();
    fd.set("statement_id", STATEMENT_ID);
    const spoofedFile = new File(
      ["<html><script>alert(1)</script></html>"],
      "bukti.jpg",
      { type: "image/jpeg" },
    );
    fd.append("files", spoofedFile);

    const res = await POST(makeUploadReq(fd));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain("bukan gambar JPG, PNG, atau WebP yang valid");
    expect(createAdminClientMock).not.toHaveBeenCalled();
    expect(createClientMock).not.toHaveBeenCalled();
  });
});
