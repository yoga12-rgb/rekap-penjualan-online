import { describe, expect, it } from "vitest";
import {
  buildActivityCsv,
  getMovementLabel,
  INV_MOVEMENT_TYPES,
  isInboundMovement,
} from "./activityUtils";

describe("inventory/activity/activityUtils", () => {
  it("lists all 13 movement types and classifies inbound vs outbound", () => {
    expect(INV_MOVEMENT_TYPES).toHaveLength(13);
    expect(isInboundMovement("production_in")).toBe(true);
    expect(isInboundMovement("sale_void")).toBe(true);
    expect(isInboundMovement("sale_out")).toBe(false);
    expect(isInboundMovement("transfer_loss")).toBe(false);
    expect(getMovementLabel("expired_out")).toBe("Expired");
  });

  it("sanitizes activity CSV cells and includes UTF-8 BOM", () => {
    const csv = buildActivityCsv([
      {
        id: "m-1",
        occurred_at: "2027-01-01T02:00:00.000Z",
        movement_type: "sale_out",
        quantity: 3,
        sku: "SO-1",
        product_name: "Soes Mini",
        unit: "box",
        location_label: "SWG · Sawangan",
        reference_type: "sale",
        notes: "=malicious",
        actor_name: "Kasir A",
      },
    ]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("'=malicious");
    expect(csv).toContain("Keluar,-3,box");
  });
});
