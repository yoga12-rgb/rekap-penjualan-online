import { beforeEach, describe, expect, it, vi } from "vitest";

const getProfileMock = vi.fn();
const createClientMock = vi.fn();
const decryptSecretMock = vi.fn((val: string | null) =>
  val ? val.replace(/^enc:/, "") : null,
);

vi.mock("@/lib/auth", () => ({
  getProfile: getProfileMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
}));

vi.mock("@/lib/secretCrypto", () => ({
  decryptSecret: decryptSecretMock,
}));

const OUTLET_1 = "11111111-1111-4111-8111-111111111111";
const OUTLET_2 = "22222222-2222-4222-8222-222222222222";
const ACCOUNT_1 = "aaaa1111-1111-4111-8111-111111111111";

function makeReq(body: unknown) {
  return new Request("http://localhost/api/outlet-admin/reveal-password", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function mockSelectRow(row: unknown, error: { message: string } | null = null) {
  createClientMock.mockResolvedValue({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: row, error }),
        }),
      }),
    }),
  });
}

describe("POST /api/outlet-admin/reveal-password", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated without querying DB", async () => {
    getProfileMock.mockResolvedValueOnce(null);
    const { POST } = await import("./route");
    const res = await POST(makeReq({ accountId: ACCOUNT_1 }));
    expect(res.status).toBe(401);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("returns 403 for unrecognized role", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "u-1",
      role: "viewer",
      outlet_id: null,
    });
    const { POST } = await import("./route");
    const res = await POST(makeReq({ accountId: ACCOUNT_1 }));
    expect(res.status).toBe(403);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("returns 400 for invalid UUID", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "u-1",
      role: "super_admin",
      outlet_id: null,
    });
    const { POST } = await import("./route");
    const res = await POST(makeReq({ accountId: "bad-id" }));
    expect(res.status).toBe(400);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("returns 404 when account does not exist", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "u-admin",
      role: "super_admin",
      outlet_id: null,
    });
    mockSelectRow(null);
    const { POST } = await import("./route");
    const res = await POST(makeReq({ accountId: ACCOUNT_1 }));
    expect(res.status).toBe(404);
  });

  it("returns 403 when kasir tries to reveal password from another outlet", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "u-kasir",
      role: "kasir",
      outlet_id: OUTLET_1,
    });
    mockSelectRow({
      id: ACCOUNT_1,
      outlet_id: OUTLET_2,
      account_password_encrypted: "enc:RahasiaLain",
    });
    const { POST } = await import("./route");
    const res = await POST(makeReq({ accountId: ACCOUNT_1 }));
    expect(res.status).toBe(403);
    expect(decryptSecretMock).not.toHaveBeenCalled();
  });

  it("returns 200 with decrypted password and no-store headers for kasir own outlet and super_admin", async () => {
    getProfileMock.mockResolvedValueOnce({
      id: "u-kasir",
      role: "kasir",
      outlet_id: OUTLET_1,
    });
    mockSelectRow({
      id: ACCOUNT_1,
      outlet_id: OUTLET_1,
      account_password_encrypted: "enc:PassKasir123!",
    });
    const { POST } = await import("./route");
    const resKasir = await POST(makeReq({ accountId: ACCOUNT_1 }));
    expect(resKasir.status).toBe(200);
    expect(resKasir.headers.get("cache-control")).toBe("no-store");
    expect(await resKasir.json()).toEqual({ password: "PassKasir123!" });

    getProfileMock.mockResolvedValueOnce({
      id: "u-admin",
      role: "super_admin",
      outlet_id: null,
    });
    mockSelectRow({
      id: ACCOUNT_1,
      outlet_id: OUTLET_2,
      account_password_encrypted: "enc:PassAdmin456!",
    });
    const resAdmin = await POST(makeReq({ accountId: ACCOUNT_1 }));
    expect(resAdmin.status).toBe(200);
    expect(await resAdmin.json()).toEqual({ password: "PassAdmin456!" });
  });
});
