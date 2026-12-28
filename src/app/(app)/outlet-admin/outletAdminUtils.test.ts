import { describe, expect, it } from "vitest";
import {
  buildGoogleMapsUrl,
  calculateDistanceMeters,
  computeOutletAdminSummary,
  DEFAULT_GEOFENCE_RADIUS_M,
  isMerchantAccountFormDirty,
  isWithinGeofence,
  maskBankAccountNumber,
  normalizeHttpUrl,
  parseCoordinatesFromInput,
  type MerchantAccountFormSnapshot,
  type OutletMerchantAccountView,
  type OutletProfileRow,
} from "./outletAdminUtils";

describe("parseCoordinatesFromInput", () => {
  it("parses raw comma-separated and space-separated coordinates", () => {
    expect(parseCoordinatesFromInput("-7.54595, 112.23307")).toEqual({
      latitude: -7.54595,
      longitude: 112.23307,
    });
    expect(parseCoordinatesFromInput("-7.54595 112.23307")).toEqual({
      latitude: -7.54595,
      longitude: 112.23307,
    });
  });

  it("parses Google Maps @lat,lng, !3d!4d pin (prioritized), ?q=, and ?ll= URLs", () => {
    expect(
      parseCoordinatesFromInput(
        "https://www.google.com/maps/place/Rajaklana/@-7.54595,112.23307,17z",
      ),
    ).toEqual({
      latitude: -7.54595,
      longitude: 112.23307,
    });

    expect(
      parseCoordinatesFromInput(
        "https://www.google.com/maps/place/Rajaklana/@-7.50000,112.20000,15z/data=!3m1!4b1!4m6!3m5!1s0x0:0x1!8m2!3d-7.54595!4d112.23307",
      ),
    ).toEqual({
      latitude: -7.54595,
      longitude: 112.23307,
    });

    expect(
      parseCoordinatesFromInput(
        "https://maps.google.com/?q=-7.54595,112.23307",
      ),
    ).toEqual({
      latitude: -7.54595,
      longitude: 112.23307,
    });

    expect(
      parseCoordinatesFromInput(
        "https://maps.google.com/maps?ll=-7.54595,112.23307",
      ),
    ).toEqual({
      latitude: -7.54595,
      longitude: 112.23307,
    });
  });

  it("rejects out-of-bounds or invalid inputs", () => {
    expect(parseCoordinatesFromInput("95, 112.23307")).toBeNull();
    expect(parseCoordinatesFromInput("-7.54595, 200")).toBeNull();
    expect(parseCoordinatesFromInput("Jl. Merdeka No. 10 Jombang")).toBeNull();
    expect(parseCoordinatesFromInput("")).toBeNull();
  });
});

describe("geofence distance helpers", () => {
  it("computes accurate distance and radius checks", () => {
    expect(
      calculateDistanceMeters(-7.54595, 112.23307, -7.54595, 112.23307),
    ).toBe(0);
    expect(
      isWithinGeofence(-7.54595, 112.23307, -7.54595, 112.23307, DEFAULT_GEOFENCE_RADIUS_M),
    ).toBe(true);

    const northDist = calculateDistanceMeters(
      -7.54595,
      112.23307,
      -7.54495,
      112.23307,
    );
    expect(northDist).toBeGreaterThan(105);
    expect(northDist).toBeLessThan(120);
    expect(isWithinGeofence(-7.54595, 112.23307, -7.54495, 112.23307, 150)).toBe(true);
    expect(isWithinGeofence(-7.54595, 112.23307, -7.54495, 112.23307, 100)).toBe(false);
  });

  it("builds Google Maps link from coordinates", () => {
    expect(buildGoogleMapsUrl(-7.54595, 112.23307)).toBe(
      "https://www.google.com/maps?q=-7.54595,112.23307",
    );
  });
});

describe("maskBankAccountNumber", () => {
  it("masks digits while revealing last 4 characters safely", () => {
    expect(maskBankAccountNumber("1234567890")).toBe("•••••• 7890");
    expect(maskBankAccountNumber("1234-5678-9012")).toBe("•••••••• 9012");
    expect(maskBankAccountNumber("1234")).toBe("••••");
    expect(maskBankAccountNumber("12")).toBe("••");
    expect(maskBankAccountNumber("")).toBe("");
    expect(maskBankAccountNumber(null)).toBe("");
  });
});

describe("normalizeHttpUrl", () => {
  it("accepts valid http/https and bare hosts, rejects unsafe schemes", () => {
    expect(normalizeHttpUrl("")).toEqual({ url: "" });
    expect(normalizeHttpUrl("gofood.co.id/jombang")).toEqual({
      url: "https://gofood.co.id/jombang",
    });
    expect(normalizeHttpUrl("https://maps.app.goo.gl/abc123")).toEqual({
      url: "https://maps.app.goo.gl/abc123",
    });
    expect("error" in normalizeHttpUrl("javascript:alert(1)")).toBe(true);
    expect("error" in normalizeHttpUrl("data:text/html,<script>x</script>")).toBe(true);
    expect("error" in normalizeHttpUrl("not a url")).toBe(true);
  });
});

describe("computeOutletAdminSummary", () => {
  const merchants = [
    { id: "m-1", name: "GoFood", color: "#00aa13" },
    { id: "m-2", name: "GrabFood", color: "#00b14f" },
    { id: "m-3", name: "ShopeeFood", color: "#ee4d2d" },
  ];
  const profile: OutletProfileRow = {
    outlet_id: "o-1",
    address: "Jl. Gus Dur No. 12",
    city: "Jombang",
    postal_code: "61419",
    google_maps_url: null,
    latitude: -7.54595,
    longitude: 112.23307,
    geofence_radius_m: 100,
    notes: null,
    updated_at: "2026-12-27T00:00:00.000Z",
  };
  const accounts: OutletMerchantAccountView[] = [
    {
      id: "a-1",
      outlet_id: "o-1",
      food_merchant_id: "m-1",
      merchant_store_name: "Rajaklana Jombang",
      merchant_store_id: "GF-01",
      account_email: "gf@rajaklana.id",
      has_password: true,
      registered_phone: "08123456789",
      owner_name: "Yoga",
      bank_name: "BCA",
      bank_account_number: "1234567890",
      bank_account_holder: "Yoga",
      store_url: null,
      status: "active",
      notes: null,
      created_at: "2026-12-27T00:00:00.000Z",
      updated_at: "2026-12-27T00:00:00.000Z",
    },
  ];

  it("summarizes address, geofence, covered merchants, and missing merchants", () => {
    const summary = computeOutletAdminSummary(profile, accounts, merchants);
    expect(summary.hasAddress).toBe(true);
    expect(summary.hasGeofence).toBe(true);
    expect(summary.accountCount).toBe(1);
    expect(summary.coveredMerchantIds).toEqual(["m-1"]);
    expect(summary.missingMerchants.map((m) => m.id)).toEqual(["m-2", "m-3"]);

    const emptySummary = computeOutletAdminSummary(null, [], merchants);
    expect(emptySummary.hasAddress).toBe(false);
    expect(emptySummary.hasGeofence).toBe(false);
    expect(emptySummary.accountCount).toBe(0);
    expect(emptySummary.missingMerchants).toHaveLength(3);
  });
});

describe("isMerchantAccountFormDirty", () => {
  const base: MerchantAccountFormSnapshot = {
    foodMerchantId: "m-1",
    storeName: "Rajaklana Jombang",
    storeId: "GF-01",
    email: "gf@rajaklana.id",
    password: "",
    clearPassword: false,
    phone: "08123456789",
    ownerName: "Yoga",
    bankName: "BCA",
    bankNumber: "1234567890",
    bankHolder: "Yoga",
    storeUrl: "https://gofood.co.id/jombang",
    status: "active",
    notes: "Catatan awal",
  };

  it("returns false when all fields match identically", () => {
    expect(isMerchantAccountFormDirty(base, { ...base })).toBe(false);
  });

  it("returns true when any field changes including password or clearPassword", () => {
    expect(isMerchantAccountFormDirty(base, { ...base, password: "secret" })).toBe(true);
    expect(isMerchantAccountFormDirty(base, { ...base, clearPassword: true })).toBe(true);
    expect(isMerchantAccountFormDirty(base, { ...base, storeName: "Rajaklana Baru" })).toBe(true);
    expect(isMerchantAccountFormDirty(base, { ...base, foodMerchantId: "m-2" })).toBe(true);
    expect(isMerchantAccountFormDirty(base, { ...base, status: "suspended" })).toBe(true);
    expect(isMerchantAccountFormDirty(base, { ...base, notes: "Berubah" })).toBe(true);
    expect(isMerchantAccountFormDirty(base, { ...base, bankNumber: "9999999999" })).toBe(true);
  });
});
