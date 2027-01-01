import { redirect } from "next/navigation";
import { getProfile, isCentralKitchenProfile } from "@/lib/auth";
import { isInventoryEnabledForProfile } from "@/lib/inventoryAccess";

export const dynamic = "force-dynamic";

export default async function Home() {
  const profile = await getProfile();
  if (profile && isCentralKitchenProfile(profile)) {
    const enabled = await isInventoryEnabledForProfile(profile);
    redirect(enabled ? "/inventory" : "/feature-locked");
  }
  redirect("/dashboard");
}
