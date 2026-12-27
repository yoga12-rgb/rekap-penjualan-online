"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronsUpDown, Check, X, Search } from "lucide-react";
import { cn } from "@/lib/utils";

export type ComboOption = { value: string; label: string; hint?: string };

export function Combobox({
  id,
  options,
  value,
  onChange,
  placeholder = "-- pilih --",
  disabled = false,
  clearable = false,
  className,
}: {
  id?: string;
  options: ComboOption[];
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
  clearable?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const comboboxId = useId();
  const listboxId = useId();
  const [dropdownPosition, setDropdownPosition] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    openUpward: boolean;
    listMaxHeight: number;
  }>({ left: 0, width: 0, openUpward: false, listMaxHeight: 224 });

  const selected = options.find((o) => o.value === value);
  const highlightedOptionId = `${comboboxId}-option-${highlight}`;

  const filtered = useMemo(() => {
    if (!query.trim()) return options;
    const q = query.toLowerCase();
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.hint ?? "").toLowerCase().includes(q),
    );
  }, [options, query]);

  // Hitung posisi dropdown saat dibuka
  useEffect(() => {
    if (open && wrapRef.current) {
      const rect = wrapRef.current.getBoundingClientRect();
      const viewportH = window.innerHeight;
      const gap = 4;
      const searchBarH = 40;
      const paddingV = 8;

      const spaceBelow = viewportH - rect.bottom - gap;
      const spaceAbove = rect.top - gap;

      const openUpward = spaceBelow < 200 && spaceAbove > spaceBelow;
      const availableSpace = openUpward ? spaceAbove : spaceBelow;
      const listMaxHeight = Math.max(
        80,
        Math.min(224, availableSpace - searchBarH - paddingV),
      );

      setDropdownPosition({
        top: openUpward ? undefined : rect.bottom + gap,
        bottom: openUpward ? viewportH - rect.top + gap : undefined,
        left: rect.left,
        width: rect.width,
        openUpward,
        listMaxHeight,
      });
    }
  }, [open]);

  // close on outside click
  useEffect(() => {
    function onDoc(e: PointerEvent) {
      const target = e.target as Node;
      const isInsideTrigger = wrapRef.current?.contains(target);
      const isInsideDropdown = dropdownRef.current?.contains(target);

      if (!isInsideTrigger && !isInsideDropdown) {
        setOpen(false);
      }
    }

    if (open) document.addEventListener("pointerdown", onDoc);
    return () => document.removeEventListener("pointerdown", onDoc);
  }, [open]);

  // Capture Escape so closing dropdown never closes an enclosing Modal.
  useEffect(() => {
    if (!open) return;
    function onCaptureKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onCaptureKey, true);
    return () => window.removeEventListener("keydown", onCaptureKey, true);
  }, [open]);

  // focus input when opened
  useEffect(() => {
    if (open) {
      setHighlight(0);
      const canAutoFocus = window.matchMedia(
        "(hover: hover) and (pointer: fine)",
      ).matches;
      if (canAutoFocus) setTimeout(() => inputRef.current?.focus(), 0);
    } else {
      setQuery("");
    }
  }, [open]);

  // keep highlighted item in view
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(
      `[data-idx='${highlight}']`,
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [highlight, filtered.length]);

  // Update posisi saat resize/scroll
  useEffect(() => {
    if (!open) return;
    function updatePos() {
      if (wrapRef.current) {
        const rect = wrapRef.current.getBoundingClientRect();
        const viewportH = window.innerHeight;
        const gap = 4;
        const searchBarH = 40;
        const paddingV = 8;

        const spaceBelow = viewportH - rect.bottom - gap;
        const spaceAbove = rect.top - gap;

        const openUpward = spaceBelow < 200 && spaceAbove > spaceBelow;
        const availableSpace = openUpward ? spaceAbove : spaceBelow;
        const listMaxHeight = Math.max(
          80,
          Math.min(224, availableSpace - searchBarH - paddingV),
        );

        setDropdownPosition({
          top: openUpward ? undefined : rect.bottom + gap,
          bottom: openUpward ? viewportH - rect.top + gap : undefined,
          left: rect.left,
          width: rect.width,
          openUpward,
          listMaxHeight,
        });
      }
    }
    window.addEventListener("resize", updatePos);
    window.addEventListener("scroll", updatePos, true);
    return () => {
      window.removeEventListener("resize", updatePos);
      window.removeEventListener("scroll", updatePos, true);
    };
  }, [open]);

  function pick(v: string) {
    onChange(v);
    setOpen(false);
  }

  function onKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const opt = filtered[highlight];
      if (opt) pick(opt.value);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  const dropdown = open && (
    <div
      ref={dropdownRef}
      id={listboxId}
      role="listbox"
      aria-label="Pilihan"
      className="pointer-events-auto fixed z-[9999] rounded-xl border overflow-hidden"
      style={{
        ...(dropdownPosition.openUpward
          ? { bottom: `${dropdownPosition.bottom}px` }
          : { top: `${dropdownPosition.top}px` }),
        left: `${dropdownPosition.left}px`,
        width: `${dropdownPosition.width}px`,
        maxWidth: "calc(100vw - 16px)",
        backgroundColor: "var(--card)",
        borderColor: "var(--border)",
        boxShadow: "var(--shadow-popover)",
      }}
    >
      <div
        className="flex items-center gap-2 px-2 py-1.5 border-b"
        style={{ borderColor: "var(--border)" }}
      >
        <Search size={14} className="text-slate-500 dark:text-slate-400 shrink-0" aria-hidden />
        <input
          ref={inputRef}
          role="searchbox"
          aria-label="Cari opsi"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setHighlight(0);
          }}
          onKeyDown={onKey}
          placeholder="Cari..."
          className="w-full bg-transparent text-base sm:text-sm outline-none"
        />
      </div>
      <div
        ref={listRef}
        className="overflow-auto py-1"
        style={{ maxHeight: `${dropdownPosition.listMaxHeight}px` }}
      >
        {filtered.length === 0 ? (
          <div
            className="px-3 py-3 text-sm text-center"
            style={{ color: "var(--muted)" }}
          >
            Tidak ada hasil
          </div>
        ) : (
          filtered.map((o, idx) => {
            const active = idx === highlight;
            const isSel = o.value === value;
            return (
              <button
                type="button"
                role="option"
                aria-selected={isSel}
                id={`${comboboxId}-option-${idx}`}
                key={o.value}
                data-idx={idx}
                onMouseEnter={() => setHighlight(idx)}
                onClick={() => pick(o.value)}
                className={cn(
                  "w-full text-left px-3 py-2 text-sm flex items-center gap-2",
                  active && "bg-[var(--hover)]",
                )}
              >
                <Check
                  size={14}
                  className={cn(
                    "shrink-0",
                    isSel ? "opacity-100 text-red-600 dark:text-red-400" : "opacity-0",
                  )}
                  aria-hidden
                />
                <span className="flex-1 truncate">{o.label}</span>
                {o.hint && (
                  <span className="text-xs" style={{ color: "var(--muted)" }}>
                    {o.hint}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div ref={wrapRef} className={cn("relative", className)}>
      <button
        ref={triggerRef}
        id={id ?? comboboxId}
        type="button"
        disabled={disabled}
        role="combobox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-haspopup="listbox"
        aria-activedescendant={
          open && filtered.length > 0 ? highlightedOptionId : undefined
        }
        onClick={() => !disabled && setOpen((v) => !v)}
        className={cn(
          "input flex items-center justify-between gap-2 text-left",
          clearable && selected && !disabled && "pr-14",
          disabled && "opacity-60 cursor-not-allowed",
        )}
      >
        <span className={cn("truncate", !selected && "text-slate-500 dark:text-slate-400")}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronsUpDown
          size={14}
          className="shrink-0 text-slate-500 dark:text-slate-400"
          aria-hidden
        />
      </button>

      {clearable && selected && !disabled && (
        <button
          type="button"
          aria-label="Hapus pilihan"
          onClick={(e) => {
            e.stopPropagation();
            onChange("");
            triggerRef.current?.focus();
          }}
          className="absolute right-7 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-[var(--hover)] hover:text-red-600 dark:hover:text-red-400"
        >
          <X size={13} aria-hidden />
        </button>
      )}

      {typeof window !== "undefined" && createPortal(dropdown, document.body)}
    </div>
  );
}