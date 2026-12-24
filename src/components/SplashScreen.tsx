"use client";
import { useEffect, useState } from "react";
import Image from "next/image";

export function SplashScreen() {
  const [visible, setVisible] = useState(false);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as { standalone?: boolean }).standalone);
    const hasShown = sessionStorage.getItem("splash_shown_v1");

    if (!isStandalone || hasShown) {
      return;
    }

    setVisible(true);
    sessionStorage.setItem("splash_shown_v1", "true");

    let removeTimer: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(() => {
      setFading(true);
      removeTimer = setTimeout(() => {
        setVisible(false);
      }, 300);
    }, 450);

    return () => {
      clearTimeout(timer);
      if (removeTimer) clearTimeout(removeTimer);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      className={`print:hidden fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-white dark:bg-[#0b1220] transition-opacity duration-500 ease-out ${
        fading ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
      style={{ minHeight: "100dvh" }}
      aria-hidden="true"
    >
      <div className="flex flex-col items-center justify-center p-6 text-center animate-fade-in">
        {/* Logo Monogram RK */}
        <div className="relative w-28 h-28 sm:w-36 sm:h-36 mb-6 drop-shadow-lg">
          <Image
            src="/icons/icon-512.png"
            alt="Rajaklana"
            fill
            sizes="(max-width: 640px) 112px, 144px"
            priority
            className="object-contain"
          />
        </div>

        {/* Brand Subtitle Typography */}
        <p className="text-sm sm:text-base font-bold tracking-widest text-slate-800 dark:text-slate-100 uppercase">
          ONLINE SELLS &amp; SURVEY
        </p>

        {/* Subtle Loading Progress Bar */}
        <div className="w-24 h-1 mt-8 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div className="h-full w-full bg-red-600 rounded-full animate-progress" />
        </div>
      </div>
    </div>
  );
}
