import { beforeEach, describe, expect, it, vi } from "vitest";

const getProfileMock = vi.fn();
const fromMock = vi.fn();
const createAdminClientMock = vi.fn(() => ({ from: fromMock }));
const resolveGoogleReviewUrlServerMock = vi.fn();

vi.mock("@/lib/auth", () => ({
  getProfile: getProfileMock,
}));

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: createAdminClientMock,
}));

vi.mock("@/lib/googleReview", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/googleReview")>();
  return {
    ...actual,
    resolveGoogleReviewUrlServer: resolveGoogleReviewUrlServerMock,
  };
});

function buildDupChain(result: { data: unknown; error: { message: string } | null }) {
  const chain = {
    select: vi.fn(),
    eq: vi.fn(),
    neq: vi.fn(),
    limit: vi.fn(),
    maybeSingle: vi.fn(async () => result),
  };
  chain.select.mockReturnValue(chain);
  chain.eq.mockReturnValue(chain);
  chain.neq.mockReturnValue(chain);
  chain.limit.mockReturnValue(chain);
  return chain;
}

describe("POST /api/product-statements/google-review-preview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fromMock.mockReset();
  });

  it("returns 401 JSON when unauthenticated", async () => {
    getProfileMock.mockResolvedValueOnce(null);
    const { POST } = await import("./route");

    const res = await POST(
      new Request("http://localhost/api/product-statements/google-review-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: "https://maps.app.goo.gl/AbCd123" }),
      }),
    );

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Unauthorized" });
    expect(resolveGoogleReviewUrlServerMock).not.toHaveBeenCalled();
  });

  it("returns 400 JSON when URL is missing or non-Google/unsafe", async () => {
    getProfileMock.mockResolvedValueOnce({ id: "u1", role: "kasir", outlet_id: "o1" });
    const { POST } = await import("./route");

    const res = await POST(
      new Request("http://localhost/api/product-statements/google-review-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: "http://169.254.169.254/latest/meta-data/" }),
      }),
    );

    expect(res.status).toBe(400);
    expect(resolveGoogleReviewUrlServerMock).not.toHaveBeenCalled();
  });

  it("returns 200 JSON with parsed snapshot when Google OG metadata is complete", async () => {
    getProfileMock.mockResolvedValueOnce({ id: "u1", role: "kasir", outlet_id: "o1" });
    resolveGoogleReviewUrlServerMock.mockResolvedValueOnce({
      resolvedUrl: "https://www.google.com/maps/reviews/data=!1sChZDSUhNMG9n",
      html: `<meta property="og:title" content="Google review of Rajaklana by Budi" /><meta property="og:description" content="★★★★★ &quot;Mantap sekali!&quot;" />`,
      blocked: false,
    });
    const dupChain = buildDupChain({ data: null, error: null });
    fromMock.mockReturnValueOnce(dupChain);

    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/product-statements/google-review-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: "https://maps.app.goo.gl/AbCd123" }),
      }),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await res.json();
    expect(body.partial).toBe(false);
    expect(body.duplicate).toBeNull();
    expect(body.normalizedUrl).toBe("gmap-review:ChZDSUhNMG9n");
    expect(body.snapshot).toMatchObject({
      reviewer_name: "Budi",
      rating: 5,
      comment: "Mantap sekali!",
      place_name: "Rajaklana",
      source: "auto",
    });
  });

  it("returns 200 with partial: true when Google returns boilerplate/empty HTML", async () => {
    getProfileMock.mockResolvedValueOnce({ id: "u1", role: "kasir", outlet_id: "o1" });
    resolveGoogleReviewUrlServerMock.mockResolvedValueOnce({
      resolvedUrl: "https://maps.app.goo.gl/NoMeta",
      html: `<meta property="og:description" content="Find local businesses, view maps and get driving directions in Google Maps." />`,
      blocked: true,
    });
    fromMock.mockReturnValueOnce(buildDupChain({ data: null, error: null }));

    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/product-statements/google-review-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: "https://maps.app.goo.gl/NoMeta" }),
      }),
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.partial).toBe(true);
    expect(typeof body.message).toBe("string");
    expect(body.duplicate).toBeNull();
  });

  it("treats Indonesian Google Maps boilerplate HTML as partial with null comment and manual source", async () => {
    getProfileMock.mockResolvedValueOnce({ id: "u1", role: "kasir", outlet_id: "o1" });
    resolveGoogleReviewUrlServerMock.mockResolvedValueOnce({
      resolvedUrl: "https://www.google.com/maps/reviews/data=!1sCi9DQUlRQUNv",
      html: `<meta content="Google Maps" property="og:title"><meta content="Mencari bisnis lokal, melihat peta, dan melihat rute di Google Maps." property="og:description">`,
      blocked: false,
    });
    fromMock.mockReturnValueOnce(buildDupChain({ data: null, error: null }));

    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/product-statements/google-review-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: "https://goo.gl/maps/5id1ciQpFaEz7EzKA" }),
      }),
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.partial).toBe(true);
    expect(body.snapshot.comment).toBeNull();
    expect(body.snapshot.place_name).toBeNull();
    expect(body.snapshot.source).toBe("manual");
  });

  it("returns duplicate metadata and honors excludeStatementId", async () => {
    getProfileMock.mockResolvedValueOnce({ id: "u1", role: "super_admin", outlet_id: null });
    resolveGoogleReviewUrlServerMock.mockResolvedValueOnce({
      resolvedUrl: "https://maps.app.goo.gl/Dup123",
      html: "",
      blocked: true,
    });
    const dupChain = buildDupChain({
      data: {
        id: "22222222-2222-4222-8222-222222222222",
        statement_number: "BA/2026/12/0009",
        statement_date: "2026-12-20",
      },
      error: null,
    });
    fromMock.mockReturnValueOnce(dupChain);

    const { POST } = await import("./route");
    const res = await POST(
      new Request("http://localhost/api/product-statements/google-review-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: "https://maps.app.goo.gl/Dup123",
          excludeStatementId: "11111111-1111-4111-8111-111111111111",
        }),
      }),
    );

    expect(res.status).toBe(200);
    expect(dupChain.neq).toHaveBeenCalledWith("status", "rejected");
    expect(dupChain.neq).toHaveBeenCalledWith("id", "11111111-1111-4111-8111-111111111111");
    const body = await res.json();
    expect(body.duplicate).toEqual({
      statementNumber: "BA/2026/12/0009",
      statementDate: "2026-12-20",
    });
  });
});
