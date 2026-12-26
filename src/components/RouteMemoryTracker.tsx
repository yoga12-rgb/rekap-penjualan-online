"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { recordVisitedHref } from "@/lib/routeMemory";

/**
 * Mencatat URL kanonis terakhir tiap rute menu ke sessionStorage agar navigasi
 * bolak-balik lewat Sidebar/MobileNavbar kembali ke URL & cache key yang sama.
 */
export function RouteMemoryTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();

  useEffect(() => {
    recordVisitedHref(pathname, search);
  }, [pathname, search]);

  return null;
}
