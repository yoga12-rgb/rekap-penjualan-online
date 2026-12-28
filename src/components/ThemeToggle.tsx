"use client";
import { useEffect, useState } from "react";
import { Sun, Moon, Monitor, type LucideIcon } from "lucide-react";
import {
  THEME_PARAM,
  isThemeParam,
  themeParam,
  type ThemeParam,
} from "@/lib/urlParams";

const THEME_STORAGE_KEY = "rajaklana_theme";

function applyTheme(theme: ThemeParam) {
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const dark = theme === "dark" || (theme === "system" && prefersDark);
  document.documentElement.classList.toggle("dark", dark);
}

function readStoredTheme(): ThemeParam {
  try {
    const params = new URLSearchParams(window.location.search);
    const urlTheme = params.get(THEME_PARAM);
    if (isThemeParam(urlTheme)) {
      localStorage.setItem(THEME_STORAGE_KEY, urlTheme);
      return urlTheme;
    }
    return themeParam(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

export function ThemeToggle() {
  const [theme, setThemeState] = useState<ThemeParam>("system");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const initial = readStoredTheme();
    setThemeState(initial);
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    applyTheme(theme);
    if (theme === "system") {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      const handler = () => applyTheme("system");
      mq.addEventListener("change", handler);
      return () => mq.removeEventListener("change", handler);
    }
  }, [theme, mounted]);

  function setTheme(nextTheme: ThemeParam) {
    setThemeState(nextTheme);
    applyTheme(nextTheme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Abaikan jika storage tidak tersedia
    }

    try {
      const params = new URLSearchParams(window.location.search);
      if (params.has(THEME_PARAM)) {
        params.set(THEME_PARAM, nextTheme);
        const search = params.toString();
        const nextUrl = `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`;
        window.history.replaceState(window.history.state, "", nextUrl);
      }
    } catch {
      // Abaikan error history API
    }
  }

  if (!mounted) {
    return <div className="w-[110px] h-9" aria-hidden />;
  }

  const opts: { v: ThemeParam; icon: LucideIcon; label: string }[] = [
    { v: "light", icon: Sun, label: "Terang" },
    { v: "dark", icon: Moon, label: "Gelap" },
    { v: "system", icon: Monitor, label: "Sistem" },
  ];

  return (
    <div
      className="inline-flex items-center rounded-xl border p-0.5"
      style={{ borderColor: "var(--border)", backgroundColor: "var(--card)" }}
      role="group"
      aria-label="Pengaturan tema"
    >
      {opts.map((o) => {
        const Icon = o.icon;
        const active = theme === o.v;
        return (
          <button
            key={o.v}
            type="button"
            onClick={() => setTheme(o.v)}
            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 ${
              active
                ? "bg-brand text-white"
                : "hover:bg-[var(--hover)] text-slate-600 dark:text-slate-300"
            }`}
            title={o.label}
            aria-label={o.label}
            aria-pressed={active}
          >
            <Icon size={14} />
          </button>
        );
      })}
    </div>
  );
}
