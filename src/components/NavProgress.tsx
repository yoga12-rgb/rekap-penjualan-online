"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Top progress bar yang muncul saat navigasi / perubahan filter.
 * Dilewati pada mount awal dan selesai cepat agar navigasi cache terasa instan.
 */
export function NavProgress() {
  const pathname = usePathname();
  const params = useSearchParams();
  const hasMountedRef = useRef(false);
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    setVisible(true);
    setProgress(25);
    let t3: ReturnType<typeof setTimeout> | undefined;
    const t1 = setTimeout(() => setProgress(75), 60);
    const t2 = setTimeout(() => {
      setProgress(100);
      t3 = setTimeout(() => {
        setVisible(false);
        setProgress(0);
      }, 120);
    }, 220);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      if (t3) clearTimeout(t3);
    };
  }, [pathname, params]);

  return (
    <div
      className="fixed left-0 top-0 z-[60] h-0.5 bg-red-600 transition-all duration-150 pointer-events-none"
      style={{
        width: `${progress}%`,
        opacity: visible ? 1 : 0,
        boxShadow: "0 0 8px rgba(220,38,38,.6)",
      }}
    />
  );
}
