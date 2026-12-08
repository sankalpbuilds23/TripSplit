import type { TravelMode } from "@/types/tripsplit";
import { TRAVEL_MODES } from "@/lib/constants";

export interface GeoPoint {
  lat: number;
  lng: number;
}

/**
 * Built-in coordinate lookup for popular Indian & international destinations
 * so the route map renders instantly without waiting for external geocoding.
 */
const KNOWN_LOCATIONS: Record<string, GeoPoint> = {
  delhi: { lat: 28.6139, lng: 77.209 },
  "new delhi": { lat: 28.6139, lng: 77.209 },
  jaipur: { lat: 26.9124, lng: 75.7873 },
  ajmer: { lat: 26.4499, lng: 74.6399 },
  pushkar: { lat: 26.4897, lng: 74.5511 },
  udaipur: { lat: 24.5854, lng: 73.7125 },
  jodhpur: { lat: 26.2389, lng: 73.0243 },
  jaisalmer: { lat: 26.9157, lng: 70.9083 },
  agra: { lat: 27.1767, lng: 78.0081 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  goa: { lat: 15.2993, lng: 74.124 },
  panaji: { lat: 15.4909, lng: 73.8278 },
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  bangalore: { lat: 12.9716, lng: 77.5946 },
  manali: { lat: 32.2432, lng: 77.1892 },
  shimla: { lat: 31.1048, lng: 77.1734 },
  leh: { lat: 34.1526, lng: 77.5771 },
  rishikesh: { lat: 30.0869, lng: 78.2676 },
  varanasi: { lat: 25.3176, lng: 82.9739 },
  kolkata: { lat: 22.5726, lng: 88.3639 },
  hyderabad: { lat: 17.385, lng: 78.4867 },
  chennai: { lat: 13.0827, lng: 80.2707 },
  kochi: { lat: 9.9312, lng: 76.2673 },
  munnar: { lat: 10.0889, lng: 77.0595 },
  patna: { lat: 25.5941, lng: 85.1376 },
  london: { lat: 51.5072, lng: -0.1276 },
  paris: { lat: 48.8566, lng: 2.3522 },
  tokyo: { lat: 35.6762, lng: 139.6503 },
  singapore: { lat: 1.3521, lng: 103.8198 },
  dubai: { lat: 25.2048, lng: 55.2708 },
  bangkok: { lat: 13.7563, lng: 100.5018 },
  "new york": { lat: 40.7128, lng: -74.006 },
  "san francisco": { lat: 37.7749, lng: -122.4194 },
};

export function lookupKnownLocation(name: string): GeoPoint | null {
  const normalized = name.trim().toLowerCase();
  if (KNOWN_LOCATIONS[normalized]) {
    return KNOWN_LOCATIONS[normalized];
  }
  const firstSegment = normalized.split(",")[0]?.trim();
  if (firstSegment && KNOWN_LOCATIONS[firstSegment]) {
    return KNOWN_LOCATIONS[firstSegment];
  }
  return null;
}

/**
 * Geocode a stop name via OpenStreetMap Nominatim with known-location fast path.
 */
export async function geocodeLocation(name: string): Promise<GeoPoint | null> {
  const cached = lookupKnownLocation(name);
  if (cached) return cached;

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
      name
    )}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": "TripSplit-App/1.0",
      },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ lat: string; lon: string }>;
    if (!Array.isArray(data) || data.length === 0) return null;
    const lat = Number.parseFloat(data[0].lat);
    const lng = Number.parseFloat(data[0].lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return { lat, lng };
  } catch {
    return null;
  }
}

/**
 * Great-circle Haversine distance in kilometers.
 */
export function haversineDistanceKm(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.round(R * c);
}

/**
 * Estimate segment travel duration string based on mode and straight-line distance
 * (with a ~1.22x road/rail detour factor for surface travel).
 */
export function estimateSegmentTravel(
  distanceKm: number,
  mode: TravelMode | null
): { distanceLabel: string; durationLabel: string } {
  const effectiveMode = mode ?? "car_cab";
  const speed = TRAVEL_MODES[effectiveMode].avgSpeedKmh;
  const multiplier = effectiveMode === "flight" ? 1.05 : 1.22;
  const estimatedRouteKm = Math.max(1, Math.round(distanceKm * multiplier));
  const totalMinutes = Math.max(10, Math.round((estimatedRouteKm / speed) * 60));
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;

  const durationLabel =
    hours > 0 ? (mins > 0 ? `~${hours}h ${mins}m` : `~${hours}h`) : `~${mins}m`;

  return {
    distanceLabel: `~${estimatedRouteKm} km`,
    durationLabel,
  };
}
