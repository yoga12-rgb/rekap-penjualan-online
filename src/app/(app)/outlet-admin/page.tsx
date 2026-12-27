import { requireProfile } from "@/lib/auth";
import {
  getCachedMerchantOptions,
  getCachedOutletsForProfile,
} from "@/lib/mastersCache";
import { createClient } from "@/lib/supabase/server";
import { OutletAdminClient } from "./OutletAdminClient";
import type {
  MerchantAccountStatus,
  OutletAdminMerchantOption,
  OutletAdminOption,
  OutletMerchantAccountView,
  OutletProfileRow,
} from "./outletAdminUtils";

export const dynamic = "force-dynamic";

type RawMerchantAccountRow = {
  id: string;
  outlet_id: string;
  food_merchant_id: string;
  merchant_store_name: string;
  merchant_store_id: string | null;
  account_email: string | null;
  account_password_encrypted: string | null;
  registered_phone: string | null;
  owner_name: string | null;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_account_holder: string | null;
  store_url: string | null;
  status: MerchantAccountStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export default async function OutletAdminPage() {
  const profile = await requireProfile();
  const supabase = await createClient();

  let profilesQuery = supabase
    .from("outlet_profiles")
    .select(
      "outlet_id,address,city,postal_code,google_maps_url,latitude,longitude,geofence_radius_m,notes,updated_at",
    );

  let accountsQuery = supabase
    .from("outlet_merchant_accounts")
    .select(
      "id,outlet_id,food_merchant_id,merchant_store_name,merchant_store_id,account_email,account_password_encrypted,registered_phone,owner_name,bank_name,bank_account_number,bank_account_holder,store_url,status,notes,created_at,updated_at",
    )
    .order("created_at", { ascending: true });

  if (profile.role === "kasir") {
    if (profile.outlet_id) {
      profilesQuery = profilesQuery.eq("outlet_id", profile.outlet_id);
      accountsQuery = accountsQuery.eq("outlet_id", profile.outlet_id);
    } else {
      profilesQuery = profilesQuery.is("outlet_id", null);
      accountsQuery = accountsQuery.is("outlet_id", null);
    }
  }

  const [outletsRes, merchantsRes, profilesRes, accountsRes] = await Promise.all([
    getCachedOutletsForProfile(profile),
    getCachedMerchantOptions(),
    profilesQuery,
    accountsQuery,
  ]);

  // Keamanan: buang ciphertext password sebelum data dikirim ke client component.
  const safeAccounts: OutletMerchantAccountView[] = (
    (accountsRes.data ?? []) as RawMerchantAccountRow[]
  ).map((row) => ({
    id: row.id,
    outlet_id: row.outlet_id,
    food_merchant_id: row.food_merchant_id,
    merchant_store_name: row.merchant_store_name,
    merchant_store_id: row.merchant_store_id,
    account_email: row.account_email,
    has_password: Boolean(row.account_password_encrypted),
    registered_phone: row.registered_phone,
    owner_name: row.owner_name,
    bank_name: row.bank_name,
    bank_account_number: row.bank_account_number,
    bank_account_holder: row.bank_account_holder,
    store_url: row.store_url,
    status: row.status,
    notes: row.notes,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }));

  const loadError =
    accountsRes.error?.message ??
    profilesRes.error?.message ??
    outletsRes.error?.message ??
    merchantsRes.error?.message ??
    null;

  return (
    <OutletAdminClient
      role={profile.role}
      myOutletId={profile.outlet_id}
      outlets={(outletsRes.data ?? []) as OutletAdminOption[]}
      merchants={(merchantsRes.data ?? []) as OutletAdminMerchantOption[]}
      profiles={(profilesRes.data ?? []) as OutletProfileRow[]}
      accounts={safeAccounts}
      loadError={loadError}
    />
  );
}
