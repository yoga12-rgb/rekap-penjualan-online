import { MasterTableSkeleton } from "@/components/ui/MasterTableSkeleton";

export default function Loading() {
  return (
    <MasterTableSkeleton
      title="Master Produk & Varian"
      cols={4}
      tableBreakpoint="lg"
    />
  );
}
