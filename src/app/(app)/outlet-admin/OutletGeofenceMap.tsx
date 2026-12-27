"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

// Default pusat peta Indonesia (Jawa Timur / Jombang area) bila outlet belum punya pin.
const DEFAULT_CENTER: [number, number] = [-7.546, 112.233];
const DEFAULT_ZOOM = 5;
const PIN_ZOOM = 16;

function createOutletPinIcon() {
  return L.divIcon({
    className: "",
    html: `<div style="display:flex;align-items:center;justify-content:center;width:32px;height:32px;transform:translate(-50%,-100%);">
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M12 2C7.86 2 4.5 5.36 4.5 9.5C4.5 14.84 12 22 12 22C12 22 19.5 14.84 19.5 9.5C19.5 5.36 16.14 2 12 2Z" fill="#b91c1c" stroke="#ffffff" stroke-width="1.8"/>
        <circle cx="12" cy="9.5" r="3" fill="#ffffff"/>
      </svg>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

export function OutletGeofenceMap({
  latitude,
  longitude,
  radiusMeters,
  outletName,
  onSelectCoordinates,
}: {
  latitude: number | null;
  longitude: number | null;
  radiusMeters: number;
  outletName: string;
  onSelectCoordinates: (lat: number, lng: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const onSelectRef = useRef(onSelectCoordinates);
  const lastCenteredRef = useRef<string>("");

  useEffect(() => {
    onSelectRef.current = onSelectCoordinates;
  }, [onSelectCoordinates]);

  // Inisialisasi instance Leaflet sekali per mount container.
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      scrollWheelZoom: true,
    });

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    map.on("click", (ev: L.LeafletMouseEvent) => {
      const lat = Number(ev.latlng.lat.toFixed(6));
      const lng = Number(ev.latlng.lng.toFixed(6));
      onSelectRef.current(lat, lng);
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
      lastCenteredRef.current = "";
    };
  }, []);

  // Sinkronisasi pin marker, lingkaran radius geofence, dan fokus kamera peta.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const hasPin =
      latitude != null &&
      longitude != null &&
      Number.isFinite(latitude) &&
      Number.isFinite(longitude);

    if (!hasPin) {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      if (circleRef.current) {
        circleRef.current.remove();
        circleRef.current = null;
      }
      lastCenteredRef.current = "";
      return;
    }

    const latlng: [number, number] = [latitude, longitude];
    if (!markerRef.current) {
      const marker = L.marker(latlng, {
        draggable: true,
        icon: createOutletPinIcon(),
        title: outletName,
      }).addTo(map);

      marker.on("dragend", () => {
        const pos = marker.getLatLng();
        onSelectRef.current(
          Number(pos.lat.toFixed(6)),
          Number(pos.lng.toFixed(6)),
        );
      });
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng(latlng);
    }

    const safeRadius = Math.max(10, Math.min(5000, Number(radiusMeters) || 100));
    if (!circleRef.current) {
      circleRef.current = L.circle(latlng, {
        radius: safeRadius,
        color: "#b91c1c",
        weight: 2,
        fillColor: "#dc2626",
        fillOpacity: 0.16,
      }).addTo(map);
    } else {
      circleRef.current.setLatLng(latlng);
      circleRef.current.setRadius(safeRadius);
    }

    const coordKey = `${latitude.toFixed(5)},${longitude.toFixed(5)}`;
    if (lastCenteredRef.current !== coordKey) {
      map.setView(latlng, Math.max(map.getZoom(), PIN_ZOOM), { animate: true });
      lastCenteredRef.current = coordKey;
    }
  }, [latitude, longitude, radiusMeters, outletName]);

  return (
    <div
      className="isolate relative z-0 overflow-hidden rounded-xl border h-[320px] sm:h-[380px] w-full"
      style={{ borderColor: "var(--border)" }}
    >
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label={`Peta geofence outlet ${outletName}`}
      />
    </div>
  );
}
