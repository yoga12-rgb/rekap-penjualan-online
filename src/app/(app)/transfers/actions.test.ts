import { beforeEach, describe, expect, it, vi } from "vitest";

const requireProfileMock = vi.fn();
const createClientMock = vi.fn();
const createAdminClientMock = vi.fn();
const revalidatePathMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  requireProfile: requireProfileMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
  createAdminClient: createAdminClientMock,
}));

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

const OUTLET_A = "11111111-1111-4111-8111-111111111111";
const OUTLET_B = "22222222-2222-4222-8222-222222222222";
const PROOF_ID = "33333333-3333-4333-8333-333333333333";

describe("transfer actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("forces kasir outlet_id and pending status on createTransferProof", async () => {
    requireProfileMock.mockResolvedValueOnce({
      id: "u-kasir",
      role: "kasir",
      outlet_id: OUTLET_A,
    });
    const insertMock = vi.fn(() => ({
      select: vi.fn(() => ({
        single: vi.fn().mockResolvedValueOnce({ data: { id: PROOF_ID }, error: null }),
      })),
    }));
    createClientMock.mockResolvedValueOnce({
      from: vi.fn(() => ({ insert: insertMock })),
    });
    createAdminClientMock.mockReturnValueOnce({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          ilike: vi.fn(() => ({
            neq: vi.fn(() => ({
              limit: vi.fn().mockResolvedValueOnce({ data: [], error: null }),
            })),
          })),
        })),
      })),
    });

    const { createTransferProof } = await import("./actions");
    const res = await createTransferProof({
      outlet_id: OUTLET_B,
      order_source: "whatsapp",
      transfer_date: "2026-12-30",
      transfer_amount: 120000,
      order_amount: 100000,
      shipping_fee: 20000,
      actual_shipping_fee: 17500,
      courier_name: "Paxel",
      tracking_number: "  AWB-123  ",
      reference_number: "REF-1",
    });

    expect(res).toEqual({ ok: true, id: PROOF_ID, duplicateRef: false });
    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        outlet_id: OUTLET_A,
        status: "pending",
        created_by: "u-kasir",
        actual_shipping_fee: 17500,
        courier_name: "Paxel",
        tracking_number: "AWB-123",
      }),
    );
    expect(revalidatePathMock).toHaveBeenCalledWith("/transfers");
    expect(revalidatePathMock).toHaveBeenCalledWith("/dashboard");
  });

  it("blocks kasir from editing verified proof and deleting non-pending proof", async () => {
    requireProfileMock.mockResolvedValue({
      id: "u-kasir",
      role: "kasir",
      outlet_id: OUTLET_A,
    });
    createClientMock.mockResolvedValue({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: PROOF_ID, outlet_id: OUTLET_A, status: "verified" },
              error: null,
            }),
          })),
        })),
      })),
    });

    const { updateTransferProof, deleteTransferProof } = await import("./actions");
    const upd = await updateTransferProof(PROOF_ID, {
      outlet_id: OUTLET_A,
      order_source: "pos",
      transfer_date: "2026-12-30",
      transfer_amount: 50000,
    });
    expect("error" in upd && upd.error).toContain("terkunci");

    const del = await deleteTransferProof(PROOF_ID);
    expect("error" in del && del.error).toContain("Menunggu Cek");
  });

  it("resets issue -> pending when kasir updates a flagged transfer proof", async () => {
    requireProfileMock.mockResolvedValueOnce({
      id: "u-kasir",
      role: "kasir",
      outlet_id: OUTLET_A,
    });
    const updateMock = vi.fn(() => ({
      eq: vi.fn(() => ({
        select: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValueOnce({ data: { id: PROOF_ID }, error: null }),
        })),
      })),
    }));
    createClientMock.mockResolvedValueOnce({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn().mockResolvedValueOnce({
              data: { id: PROOF_ID, outlet_id: OUTLET_A, status: "issue" },
              error: null,
            }),
          })),
        })),
        update: updateMock,
      })),
    });

    const { updateTransferProof } = await import("./actions");
    const res = await updateTransferProof(PROOF_ID, {
      outlet_id: OUTLET_A,
      order_source: "pos",
      transfer_date: "2026-12-30",
      transfer_amount: 100000,
    });

    expect(res).toEqual({ ok: true, duplicateRef: false });
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ status: "pending" }),
    );
  });

  it("restricts verifyTransferProof and bank account mutations to super_admin", async () => {
    requireProfileMock.mockResolvedValue({
      id: "u-kasir",
      role: "kasir",
      outlet_id: OUTLET_A,
    });

    const { verifyTransferProof, createBankAccount } = await import("./actions");
    expect("error" in (await verifyTransferProof(PROOF_ID, { status: "verified" }))).toBe(true);
    expect(
      "error" in
        (await createBankAccount({
          label: "BCA",
          bank_name: "BCA",
          account_number: "123456",
          account_holder: "PT Test",
        })),
    ).toBe(true);
  });
});
