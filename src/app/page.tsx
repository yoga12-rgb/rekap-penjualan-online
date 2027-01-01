import { redirect } from "next/navigation";
import { getProfile, isCentralKitchenProfile } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Home() {
  const profile = await getProfile();
  if (profile && isCentralKitchenProfile(profile)) {
    redirect("/inventory");
  }
  redirect("/dashboard");
}
