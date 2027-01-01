import { beforeEach, describe, expect, it, vi } from "vitest";

const requireProfileMock = vi.fn();
const requireAdminMock = vi.fn();
const revalidatePathMock = vi.fn();
const invalidateMasterTagsMock = vi.fn();
const fromMock = vi.fn();
const rpcMock = vi.fn();
const adminFromMock = vi.fn();
const createClientMock = vi.fn(async () => ({
  from: fromMock,
  rpc: rpcMock,
}));
const createAdminClientMock = vi.fn(() => ({
  from: adminFromMock,
}));
const resolveGoogleReviewUrlServerMock = vi.fn(async () => ({
  resolvedUrl: null,
  html: "",
  blocked: true,
}));

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

vi.mock("@/lib/auth", () => ({
  requireProfile: requireProfileMock,
  requireAdmin: requireAdminMock,
}));

vi.mock("@/lib/mastersCache", () => ({
  MASTER_CACHE_TAGS: {
    statementCategories: "masters:statement-categories",
    pendingStatements: "statements:pending",
  },
  invalidateMasterTags: invalidateMasterTagsMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
  createAdminClient: createAdminClientMock,
}));

vi.mock("@/lib/googleReview", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/googleReview")>();
  return {
    ...actual,
    resolveGoogleReviewUrlServer: resolveGoogleReviewUrlServerMock,
  };
});

const OUTLET_ID = "4165f7a4-6bcb-4399-a93d-23c7c51b9ece";
const CASHIER_ID = "8d711f5b-7726-4d8e-ba51-c180ea037a5e";
const STATEMENT_ID = "6f865d1b-e31e-4fa4-bad2-bc5690d1c532";
const VALID_SIG = `data:image/png;base64,${"A".repeat(200)}`;

function createSelectChain(result: { data: unknown; error: { message: string } | null }) {
  const chain = {
    select: vi.fn(),
    eq: vi.fn(),
    neq: vi.fn(),
    in: vi.fn(),
    limit: vi.fn(),
    maybeSingle: vi.fn(async () => result),
    single: vi.fn(async () => result),
    then: (onFulfilled?: (v: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
      Promise.resolve(result).then(onFulfilled, onRejected),
  };
  chain.select.mockReturnValue(chain);
  chain.eq.mockReturnValue(chain);
  chain.neq.mockReturnValue(chain);
  chain.in.mockReturnValue(chain);
  chain.limit.mockReturnValue(chain);
  return chain;
}

describe("product statement cashier linking", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fromMock.mockReset();
    adminFromMock.mockReset();
  });

  it("createProductStatement auto-links cashier_id and canonicalizes cashier_name case", async () => {
    requireProfileMock.mockResolvedValueOnce({
      id: "user-1",
      role: "super_admin",
      outlet_id: null,
    });

    const cashiersQuery = createSelectChain({
      data: [{ id: CASHIER_ID, name: "BAEBY FAIRUZ HASIBUAN" }],
      error: null,
    });

    const insertedStatementPayloads: unknown[] = [];
    const statementsInsertChain = {
      insert: vi.fn((payload: unknown) => {
        insertedStatementPayloads.push(payload);
        return {
          select: vi.fn(() => ({
            single: vi.fn(async () => ({
              data: { id: STATEMENT_ID, statement_number: "BA/2026/12/0004" },
              error: null,
            })),
          })),
        };
      }),
      delete: vi.fn(() => ({ eq: vi.fn(async () => ({ error: null })) })),
    };

    const itemsInsertChain = {
      insert: vi.fn(async () => ({ error: null })),
    };

    fromMock.mockImplementation((table: string) => {
      if (table === "bundling_cashiers") return cashiersQuery;
      if (table === "product_statements") return statementsInsertChain;
      if (table === "product_statement_items") return itemsInsertChain;
      throw new Error(`Unexpected table: ${table}`);
    });

    const { createProductStatement } = await import("./actions");
    const res = await createProductStatement({
      outlet_id: OUTLET_ID,
      statement_date: "2026-12-25",
      cashier_name: "  baeby  fairuz hasibuan ",
      division: "Kasir Jombang",
      category_id: null,
      description: "Produk rusak saat pengiriman",
      items: [{ product_name: "Abon Pedas", qty: 1 }],
      cashier_signature_data: VALID_SIG,
    });

    expect(res).toEqual({
      ok: true,
      id: STATEMENT_ID,
      statementNumber: "BA/2026/12/0004",
    });
    expect(insertedStatementPayloads[0]).toMatchObject({
      cashier_id: CASHIER_ID,
      cashier_name: "BAEBY FAIRUZ HASIBUAN",
    });
    expect(invalidateMasterTagsMock).toHaveBeenCalledWith("statements:pending");
  });

  it("createProductStatement stores cashier_id: null for unlisted custom cashier names", async () => {
    requireProfileMock.mockResolvedValueOnce({
      id: "user-1",
      role: "super_admin",
      outlet_id: null,
    });

    const cashiersQuery = createSelectChain({
      data: [{ id: CASHIER_ID, name: "BAEBY FAIRUZ HASIBUAN" }],
      error: null,
    });

    const insertedStatementPayloads: unknown[] = [];
    const statementsInsertChain = {
      insert: vi.fn((payload: unknown) => {
        insertedStatementPayloads.push(payload);
        return {
          select: vi.fn(() => ({
            single: vi.fn(async () => ({
              data: { id: STATEMENT_ID, statement_number: "BA/2026/12/0005" },
              error: null,
            })),
          })),
        };
      }),
      delete: vi.fn(() => ({ eq: vi.fn(async () => ({ error: null })) })),
    };

    const itemsInsertChain = {
      insert: vi.fn(async () => ({ error: null })),
    };

    fromMock.mockImplementation((table: string) => {
      if (table === "bundling_cashiers") return cashiersQuery;
      if (table === "product_statements") return statementsInsertChain;
      if (table === "product_statement_items") return itemsInsertChain;
      throw new Error(`Unexpected table: ${table}`);
    });

    const { createProductStatement } = await import("./actions");
    const res = await createProductStatement({
      outlet_id: OUTLET_ID,
      statement_date: "2026-12-25",
      cashier_name: "Kasir Pengganti Harian",
      division: "Kasir Jombang",
      category_id: null,
      description: "Produk expired di etalase",
      items: [{ product_name: "Abon Original", qty: 2 }],
      cashier_signature_data: VALID_SIG,
    });

    expect(res.ok).toBe(true);
    expect(insertedStatementPayloads[0]).toMatchObject({
      cashier_id: null,
      cashier_name: "Kasir Pengganti Harian",
    });
  });

  it("updateProductStatement preserves validated cashier_id and canonical name", async () => {
    requireProfileMock.mockResolvedValueOnce({
      id: "user-1",
      role: "super_admin",
      outlet_id: null,
    });

    const existingStatementQuery = createSelectChain({
      data: { id: STATEMENT_ID, outlet_id: OUTLET_ID, status: "approved" },
      error: null,
    });

    const cashierByIdQuery = createSelectChain({
      data: { id: CASHIER_ID, name: "BAEBY FAIRUZ HASIBUAN" },
      error: null,
    });

    const updatedPayloads: unknown[] = [];
    const statementsUpdateChain = {
      update: vi.fn((payload: unknown) => {
        updatedPayloads.push(payload);
        return { eq: vi.fn(async () => ({ error: null })) };
      }),
    };

    const itemsChain = {
      delete: vi.fn(() => ({ eq: vi.fn(async () => ({ error: null })) })),
      insert: vi.fn(async () => ({ error: null })),
    };

    let psCall = 0;
    fromMock.mockImplementation((table: string) => {
      if (table === "product_statements") {
        psCall += 1;
        return psCall === 1 ? existingStatementQuery : statementsUpdateChain;
      }
      if (table === "bundling_cashiers") return cashierByIdQuery;
      if (table === "product_statement_items") return itemsChain;
      throw new Error(`Unexpected table: ${table}`);
    });

    const { updateProductStatement } = await import("./actions");
    const res = await updateProductStatement(STATEMENT_ID, {
      outlet_id: OUTLET_ID,
      statement_date: "2026-12-25",
      cashier_id: CASHIER_ID,
      cashier_name: "baeby fairuz hasibuan",
      division: "Kasir Jombang",
      category_id: null,
      description: "Update keterangan surat",
      items: [{ product_name: "Abon Pedas", qty: 1 }],
      cashier_signature_data: null,
    });

    expect(res).toEqual({ ok: true });
    expect(updatedPayloads[0]).toMatchObject({
      cashier_id: CASHIER_ID,
      cashier_name: "BAEBY FAIRUZ HASIBUAN",
    });
  });

  it("createProductStatement saves valid Google Review URL, normalized key, and snapshot", async () => {
    requireProfileMock.mockResolvedValueOnce({
      id: "user-1",
      role: "super_admin",
      outlet_id: null,
    });

    const cashiersQuery = createSelectChain({
      data: [{ id: CASHIER_ID, name: "BAEBY FAIRUZ HASIBUAN" }],
      error: null,
    });
    const dupQuery = createSelectChain({ data: null, error: null });
    adminFromMock.mockReturnValueOnce(dupQuery);

    const insertedStatementPayloads: unknown[] = [];
    const statementsInsertChain = {
      insert: vi.fn((payload: unknown) => {
        insertedStatementPayloads.push(payload);
        return {
          select: vi.fn(() => ({
            single: vi.fn(async () => ({
              data: { id: STATEMENT_ID, statement_number: "BA/2026/12/0006" },
              error: null,
            })),
          })),
        };
      }),
      delete: vi.fn(() => ({ eq: vi.fn(async () => ({ error: null })) })),
    };

    fromMock.mockImplementation((table: string) => {
      if (table === "bundling_cashiers") return cashiersQuery;
      if (table === "product_statements") return statementsInsertChain;
      if (table === "product_statement_items") {
        return { insert: vi.fn(async () => ({ error: null })) };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    const { createProductStatement } = await import("./actions");
    const res = await createProductStatement({
      outlet_id: OUTLET_ID,
      statement_date: "2026-12-25",
      cashier_name: "BAEBY FAIRUZ HASIBUAN",
      division: "Kasir Jombang",
      category_id: null,
      description: "Compliment Google Review bintang 5",
      items: [{ product_name: "Abon Pedas", qty: 1 }],
      cashier_signature_data: VALID_SIG,
      google_review_url: "https://maps.app.goo.gl/AbCdEf?g_st=aw",
      google_review_snapshot: {
        reviewer_name: "Budi",
        rating: 5,
        comment: "Enak banget!",
        place_name: "Rajaklana Jombang",
        resolved_url: "https://www.google.com/maps/reviews/data=!1sChZDSUhNMG9n",
        fetched_at: "2026-12-25T01:00:00Z",
        source: "hybrid",
      },
    });

    expect(res.ok).toBe(true);
    expect(insertedStatementPayloads[0]).toMatchObject({
      google_review_url: "https://maps.app.goo.gl/AbCdEf?g_st=aw",
      google_review_normalized_url: "gmap-review:ChZDSUhNMG9n",
      google_review_snapshot: {
        reviewer_name: "Budi",
        rating: 5,
        comment: "Enak banget!",
        place_name: "Rajaklana Jombang",
        resolved_url: "https://www.google.com/maps/reviews/data=!1sChZDSUhNMG9n",
        fetched_at: "2026-12-25T01:00:00Z",
        source: "hybrid",
      },
    });
  });

  it("createProductStatement rejects invalid non-Google review URLs", async () => {
    requireProfileMock.mockResolvedValueOnce({
      id: "user-1",
      role: "kasir",
      outlet_id: OUTLET_ID,
    });
    fromMock.mockImplementation((table: string) => {
      if (table === "bundling_cashiers") {
        return createSelectChain({ data: [], error: null });
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    const { createProductStatement } = await import("./actions");
    const res = await createProductStatement({
      outlet_id: OUTLET_ID,
      statement_date: "2026-12-25",
      cashier_name: "Kasir Test",
      division: "Kasir Jombang",
      category_id: null,
      description: "Compliment Google Review",
      items: [{ product_name: "Abon Pedas", qty: 1 }],
      cashier_signature_data: VALID_SIG,
      google_review_url: "https://evil.com/review/fake",
    });

    expect(res.error).toMatch(/Google Maps/i);
    expect(adminFromMock).not.toHaveBeenCalled();
  });

  it("createProductStatement blocks duplicate active Google Review URLs", async () => {
    requireProfileMock.mockResolvedValueOnce({
      id: "user-1",
      role: "kasir",
      outlet_id: OUTLET_ID,
    });
    fromMock.mockImplementation((table: string) => {
      if (table === "bundling_cashiers") {
        return createSelectChain({ data: [], error: null });
      }
      throw new Error(`Unexpected table: ${table}`);
    });
    adminFromMock.mockReturnValueOnce(
      createSelectChain({
        data: { id: "other-id", statement_number: "BA/2026/12/0001" },
        error: null,
      }),
    );

    const { createProductStatement } = await import("./actions");
    const res = await createProductStatement({
      outlet_id: OUTLET_ID,
      statement_date: "2026-12-25",
      cashier_name: "Kasir Test",
      division: "Kasir Jombang",
      category_id: null,
      description: "Compliment Google Review duplikat",
      items: [{ product_name: "Abon Pedas", qty: 1 }],
      cashier_signature_data: VALID_SIG,
      google_review_url: "https://maps.app.goo.gl/DupShort?g_st=ic",
    });

    expect(res.error).toContain("sudah pernah digunakan");
    expect(res.error).toContain("BA/2026/12/0001");
  });

  it("approveProductStatement triggers fn_inv_apply_statement_disposal with requested mode", async () => {
    requireAdminMock.mockResolvedValue({
      id: "admin-1",
      role: "super_admin",
      outlet_id: null,
    });
    fromMock.mockImplementation((table: string) => {
      if (table === "product_statements") {
        return {
          update: () => ({
            eq: async () => ({ error: null }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });
    rpcMock.mockResolvedValueOnce({
      data: { status: "deducted", total_deducted: 2, total_shortage: 0 },
      error: null,
    });

    const { approveProductStatement } = await import("./actions");
    const res = await approveProductStatement(STATEMENT_ID, {
      spv_name: "SPV Uji",
      signature_data: VALID_SIG,
      stock_disposal_mode: "available",
    });

    expect("ok" in res && res.ok).toBe(true);
    expect(rpcMock).toHaveBeenCalledWith("fn_inv_apply_statement_disposal", {
      p_statement_id: STATEMENT_ID,
      p_mode: "available",
    });
    expect("stockDisposal" in res ? res.stockDisposal : null).toMatchObject({
      status: "deducted",
    });
  });
});
