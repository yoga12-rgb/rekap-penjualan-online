"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createClient } from "@/lib/supabase/client";
import { toast } from "@/components/Toast";

type TransferEventRow = {
  id?: string;
  code?: string;
  status?: string;
  from_location_id?: string;
  to_location_id?: string;
};

const REALTIME_ENABLED =
  process.env.NEXT_PUBLIC_ENABLE_REALTIME !== "false";

const InventoryTransferInboxContext = createContext<number>(0);

export function InventoryTransferInboxProvider({
  initialCount,
  myOutletId,
  isAdmin,
  children,
}: {
  initialCount: number;
  myOutletId: string | null;
  isAdmin: boolean;
  children: React.ReactNode;
}) {
  const [count, setCount] = useState<number>(initialCount);
  const [prevInitial, setPrevInitial] = useState<number>(initialCount);
  if (prevInitial !== initialCount) {
    setPrevInitial(initialCount);
    setCount(initialCount);
  }
  const lastFetchedAtRef = useRef<number>(0);
  const seenEventsRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);
  const supabase = useMemo(() => createClient(), []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshCount = useCallback(async () => {
    if (!isAdmin && !myOutletId) return;
    lastFetchedAtRef.current = Date.now();
    try {
      let query = supabase
        .from("inv_transfers")
        .select("id", { count: "exact", head: true })
        .in("status", ["pending", "in_transit"]);

      if (!isAdmin && myOutletId) {
        query = query.eq("to_location_id", myOutletId);
      }

      const { count: nextCount, error } = await query;
      if (!mountedRef.current || error) return;
      setCount(nextCount ?? 0);
    } catch {
      // Abaikan error jaringan sementara
    }
  }, [supabase, isAdmin, myOutletId]);

  useEffect(() => {
    if (!REALTIME_ENABLED || (!isAdmin && !myOutletId)) return;

    let channel: ReturnType<typeof supabase.channel> | null = null;
    let debounceTimer: number | null = null;

    const scheduleRefresh = () => {
      if (debounceTimer !== null) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        void refreshCount();
      }, 400);
    };

    const handleRealtimePayload = (payload: {
      eventType: string;
      new: TransferEventRow;
      old: TransferEventRow;
    }) => {
      const nextRow = payload.new ?? {};
      const prevRow = payload.old ?? {};
      const transferId = typeof nextRow.id === "string" ? nextRow.id : "";
      const code = typeof nextRow.code === "string" ? nextRow.code : "";
      const status = typeof nextRow.status === "string" ? nextRow.status : "";

      if (myOutletId && transferId && status) {
        const eventKey = `${transferId}:${status}:${payload.eventType}`;
        if (!seenEventsRef.current.has(eventKey)) {
          if (
            payload.eventType === "INSERT" &&
            nextRow.to_location_id === myOutletId &&
            (status === "pending" || status === "in_transit")
          ) {
            seenEventsRef.current.add(eventKey);
            toast(`Transfer stok baru masuk (${code || "menunggu konfirmasi"})`, "info");
          } else if (
            payload.eventType === "UPDATE" &&
            prevRow.status !== status
          ) {
            if (
              nextRow.to_location_id === myOutletId &&
              status === "in_transit"
            ) {
              seenEventsRef.current.add(eventKey);
              toast(`Transfer stok ${code} sedang dikirim ke lokasi Anda`, "info");
            } else if (nextRow.from_location_id === myOutletId) {
              if (status === "received") {
                seenEventsRef.current.add(eventKey);
                toast(`Transfer stok ${code} telah diterima`, "success");
              } else if (status === "rejected") {
                seenEventsRef.current.add(eventKey);
                toast(`Transfer stok ${code} ditolak — stok dikembalikan`, "error");
              } else if (status === "cancelled") {
                seenEventsRef.current.add(eventKey);
                toast(`Transfer stok ${code} dibatalkan`, "info");
              }
            }
          }
        }
      }

      scheduleRefresh();
    };

    const teardown = () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      if (channel) {
        void supabase.removeChannel(channel);
        channel = null;
      }
    };

    const subscribe = () => {
      if (channel || document.visibilityState !== "visible") return;
      channel = supabase
        .channel("inv-transfer-inbox")
        .on(
          "postgres_changes" as never,
          { event: "*", schema: "public", table: "inv_transfers" },
          handleRealtimePayload,
        )
        .subscribe();
    };

    subscribe();

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        subscribe();
        if (Date.now() - lastFetchedAtRef.current >= 5000) {
          void refreshCount();
        }
      } else {
        teardown();
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      teardown();
    };
  }, [supabase, isAdmin, myOutletId, refreshCount]);

  return (
    <InventoryTransferInboxContext.Provider value={count}>
      {children}
    </InventoryTransferInboxContext.Provider>
  );
}

export function useInventoryTransferInboxCount(): number {
  return useContext(InventoryTransferInboxContext);
}
