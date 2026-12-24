import { beforeEach, describe, expect, it, vi } from "vitest";

const getProfileMock = vi.fn();
const maybeSingleMock = vi.fn();
const eqMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }));
const selectMock = vi.fn(() => ({ eq: eqMock }));
const fromMock = vi.fn(() => ({ select: selectMock }));
const createClientMock = vi.fn(async () => ({
  from: fromMock,
}));

vi.mock("@/lib/auth", () => ({
  getProfile: getProfileMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
}));

const VALID_UUID = "11111111-1111-4111-8111-111111111111";

describe("GET /api/product-statements/[id]/signatures", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 JSON when unauthenticated without querying Supabase", async () => {
    getProfileMock.mockResolvedValueOnce(null);
    const { GET } = await import("./route");

    const res = await GET(
      new Request(`http://localhost/api/product-statements/${VALID_UUID}/signatures`),
      { params: Promise.resolve({ id: VALID_UUID }) },
    );

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Unauthorized" });
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("returns 400 JSON when id is not a valid UUID", async () => {
    getProfileMock.mockResolvedValueOnce({ id: "u1", role: "kasir", outlet_id: "o1" });
    const { GET } = await import("./route");

    const res = await GET(
      new Request("http://localhost/api/product-statements/not-a-uuid/signatures"),
      { params: Promise.resolve({ id: "not-a-uuid" }) },
    );

    expect(res.status).toBe(400);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("returns 404 JSON when statement is missing or blocked by RLS", async () => {
    getProfileMock.mockResolvedValueOnce({ id: "u1", role: "kasir", outlet_id: "o1" });
    maybeSingleMock.mockResolvedValueOnce({ data: null, error: null });
    const { GET } = await import("./route");

    const res = await GET(
      new Request(`http://localhost/api/product-statements/${VALID_UUID}/signatures`),
      { params: Promise.resolve({ id: VALID_UUID }) },
    );

    expect(res.status).toBe(404);
    expect(fromMock).toHaveBeenCalledWith("product_statements");
    expect(selectMock).toHaveBeenCalledWith(
      "id, cashier_signature_data, spv_signature_data",
    );
    expect(eqMock).toHaveBeenCalledWith("id", VALID_UUID);
  });

  it("returns 500 JSON when database query fails", async () => {
    getProfileMock.mockResolvedValueOnce({ id: "u1", role: "super_admin", outlet_id: null });
    maybeSingleMock.mockResolvedValueOnce({
      data: null,
      error: { message: "DB connection failed" },
    });
    const { GET } = await import("./route");

    const res = await GET(
      new Request(`http://localhost/api/product-statements/${VALID_UUID}/signatures`),
      { params: Promise.resolve({ id: VALID_UUID }) },
    );

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "DB connection failed" });
  });

  it("returns 200 JSON with private max-age cache when ?v= is provided", async () => {
    getProfileMock.mockResolvedValueOnce({ id: "u1", role: "super_admin", outlet_id: null });
    maybeSingleMock.mockResolvedValueOnce({
      data: {
        id: VALID_UUID,
        cashier_signature_data: "data:image/png;base64,cashier",
        spv_signature_data: "data:image/png;base64,spv",
      },
      error: null,
    });
    const { GET } = await import("./route");

    const res = await GET(
      new Request(
        `http://localhost/api/product-statements/${VALID_UUID}/signatures?v=2026-12-24T10%3A00%3A00Z`,
      ),
      { params: Promise.resolve({ id: VALID_UUID }) },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=3600");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(await res.json()).toEqual({
      cashier_signature_data: "data:image/png;base64,cashier",
      spv_signature_data: "data:image/png;base64,spv",
    });
  });

  it("returns 200 JSON with private no-store when ?v= is omitted", async () => {
    getProfileMock.mockResolvedValueOnce({ id: "u1", role: "kasir", outlet_id: "o1" });
    maybeSingleMock.mockResolvedValueOnce({
      data: {
        id: VALID_UUID,
        cashier_signature_data: "data:image/png;base64,cashier",
        spv_signature_data: null,
      },
      error: null,
    });
    const { GET } = await import("./route");

    const res = await GET(
      new Request(`http://localhost/api/product-statements/${VALID_UUID}/signatures`),
      { params: Promise.resolve({ id: VALID_UUID }) },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(await res.json()).toEqual({
      cashier_signature_data: "data:image/png;base64,cashier",
      spv_signature_data: null,
    });
  });
});
