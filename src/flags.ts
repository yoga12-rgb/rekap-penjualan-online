import { dedupe, flag } from "flags/next";
import { vercelAdapter } from "@flags-sdk/vercel";
import { getProfile } from "@/lib/auth";

export type FlagEntities = {
  user?: {
    id: string;
    role: string;
    outletId?: string;
    locationType?: string;
  };
};

const identify = dedupe(async (): Promise<FlagEntities> => {
  try {
    const profile = await getProfile();
    if (!profile) return {};
    return {
      user: {
        id: profile.id,
        role: profile.role,
        ...(profile.outlet_id ? { outletId: profile.outlet_id } : {}),
        ...(profile.location_type
          ? { locationType: profile.location_type }
          : {}),
      },
    };
  } catch {
    return {};
  }
});

export const inventoryModuleFlag = flag<boolean, FlagEntities>({
  key: "inventory-module",
  description:
    "Aktifkan modul Inventaris, Produksi, dan sync stok transaksi online untuk Kasir & PRO",
  defaultValue: false,
  options: [
    { value: false, label: "Off (Hanya Super Admin)" },
    { value: true, label: "On (Aktif untuk Kasir & PRO)" },
  ],
  identify,
  adapter: vercelAdapter,
});
