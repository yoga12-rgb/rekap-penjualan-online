import { requireProfile } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function PrintLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireProfile();
  return (
    <div className="min-h-screen bg-slate-200 text-black print:bg-white">
      {children}
    </div>
  );
}
