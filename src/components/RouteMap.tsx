"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { TRAVEL_MODES } from "@/lib/constants";
import {
  estimateSegmentTravel,
  geocodeLocation,
  haversineDistanceKm,
  lookupKnownLocation,
  type GeoPoint,
} from "@/lib/geo";
import type { RouteStop, TravelMode } from "@/types/tripsplit";

interface RouteMapProps {
  stops: RouteStop[];
}

export default function RouteMap({ stops }: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const [coordsMap, setCoordsMap] = useState<Record<string, GeoPoint>>({});
  const [resolving, setResolving] = useState(false);

  // Resolve coordinates for any stop missing lat/lng
  useEffect(() => {
    let cancelled = false;
    async function resolveStops() {
      const next: Record<string, GeoPoint> = {};
      const pending: RouteStop[] = [];

      for (const s of stops) {
        if (typeof s.lat === "number" && typeof s.lng === "number") {
          next[s.id] = { lat: s.lat, lng: s.lng };
        } else {
          const known = lookupKnownLocation(s.location_name);
          if (known) {
            next[s.id] = known;
          } else {
            pending.push(s);
          }
        }
      }

      if (!cancelled) {
        setCoordsMap((prev) => ({ ...prev, ...next }));
      }

      if (pending.length > 0) {
        setResolving(true);
        for (const s of pending) {
          if (cancelled) break;
          const pt = await geocodeLocation(s.location_name);
          if (pt && !cancelled) {
            setCoordsMap((prev) => ({ ...prev, [s.id]: pt }));
          }
        }
        if (!cancelled) setResolving(false);
      }
    }

    resolveStops();
    return () => {
      cancelled = true;
    };
  }, [stops]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      zoomControl: true,
      scrollWheelZoom: false,
    }).setView([26.9124, 75.7873], 6);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Plot markers and color-coded travel mode polylines
  const plottedStops = useMemo(() => {
    return stops
      .map((stop, idx) => {
        const pt =
          typeof stop.lat === "number" && typeof stop.lng === "number"
            ? { lat: stop.lat, lng: stop.lng }
            : coordsMap[stop.id];
        return pt ? { stop, idx, point: pt } : null;
      })
      .filter((x): x is { stop: RouteStop; idx: number; point: GeoPoint } => x !== null);
  }, [stops, coordsMap]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    if (plottedStops.length === 0) return;

    const bounds = L.latLngBounds([]);

    // Draw segments between consecutive plotted stops
    for (let i = 0; i < plottedStops.length - 1; i++) {
      const a = plottedStops[i];
      const b = plottedStops[i + 1];
      const mode: TravelMode = a.stop.travel_mode_to_next ?? "car_cab";
      const cfg = TRAVEL_MODES[mode];
      const km = haversineDistanceKm(a.point, b.point);
      const est = estimateSegmentTravel(km, mode);

      const line = L.polyline(
        [
          [a.point.lat, a.point.lng],
          [b.point.lat, b.point.lng],
        ],
        {
          color: cfg.color,
          weight: 4,
          opacity: 0.85,
          dashArray: mode === "flight" ? "8 6" : mode === "walking" ? "3 5" : undefined,
        }
      );

      line.bindTooltip(
        `${a.stop.location_name} → ${b.stop.location_name}<br/><strong>${cfg.label}</strong> · ${est.distanceLabel} (${est.durationLabel})`,
        { sticky: true }
      );
      line.addTo(group);
    }

    // Draw numbered markers
    plottedStops.forEach(({ stop, idx, point }) => {
      const isOrigin = idx === 0;
      const isDest = idx === stops.length - 1;
      const bg = isOrigin ? "#4F46E5" : isDest ? "#059669" : "#D97706";

      const icon = L.divIcon({
        className: "tripsplit-map-pin",
        html: `<div style="background:${bg};color:#fff;width:28px;height:28px;border-radius:9999px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;border:2.5px solid #fff;box-shadow:0 2px 8px rgba(15,23,42,0.28);">${
          idx + 1
        }</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const marker = L.marker([point.lat, point.lng], { icon });
      marker.bindPopup(
        `<div style="font-size:13px;line-height:1.4"><strong>${idx + 1}. ${
          stop.location_name
        }</strong>${
          stop.duration_notes ? `<br/><span style="color:#475569">${stop.duration_notes}</span>` : ""
        }</div>`
      );
      marker.addTo(group);
      bounds.extend([point.lat, point.lng]);
    });

    if (plottedStops.length === 1) {
      map.setView([plottedStops[0].point.lat, plottedStops[0].point.lng], 10);
    } else {
      map.fitBounds(bounds, { padding: [36, 36] });
    }
  }, [plottedStops, stops.length]);

  const totalDistanceKm = useMemo(() => {
    let total = 0;
    for (let i = 0; i < plottedStops.length - 1; i++) {
      total += haversineDistanceKm(plottedStops[i].point, plottedStops[i + 1].point);
    }
    return total;
  }, [plottedStops]);

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Interactive Route Map
          </h3>
          <p className="text-xs text-slate-500">
            {plottedStops.length}/{stops.length} stops plotted
            {totalDistanceKm > 0 ? ` · ~${Math.round(totalDistanceKm * 1.2)} km estimated route` : ""}
            {resolving ? " · Geocoding locations..." : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-slate-600">
          {(["train", "car_cab", "bus", "flight"] as TravelMode[]).map((m) => (
            <span key={m} className="inline-flex items-center gap-1">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: TRAVEL_MODES[m].color }}
              />
              {TRAVEL_MODES[m].shortLabel}
            </span>
          ))}
        </div>
      </div>
      <div ref={containerRef} className="h-[340px] w-full bg-slate-100 md:h-[420px]" />
    </div>
  );
}
