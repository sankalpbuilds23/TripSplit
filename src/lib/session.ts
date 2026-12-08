import { AVATAR_COLORS } from "@/lib/constants";
import type { LocalUserSession } from "@/types/tripsplit";

const SESSION_KEY = "tripsplit_user_session_v1";
const RECENT_TRIPS_KEY = "tripsplit_recent_trips_v1";

export interface RecentTripEntry {
  id: string;
  name: string;
  origin: string;
  destination: string;
  join_code: string;
  status: "active" | "closed";
  visited_at: string;
}

export function getStoredSession(): LocalUserSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as LocalUserSession;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: LocalUserSession): LocalUserSession {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }
  return session;
}

export function ensureUserSession(preferredName?: string): LocalUserSession {
  const existing = getStoredSession();
  if (existing && (!preferredName || existing.displayName === preferredName)) {
    return existing;
  }
  const userId = existing?.userId ?? `usr_${crypto.randomUUID()}`;
  const colorIndex = Math.floor(Math.random() * AVATAR_COLORS.length);
  const session: LocalUserSession = {
    userId,
    displayName: preferredName?.trim() || existing?.displayName || "Traveler",
    avatarColor: existing?.avatarColor ?? AVATAR_COLORS[colorIndex],
    email: existing?.email ?? null,
  };
  return saveStoredSession(session);
}

export function getRecentTrips(): RecentTripEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_TRIPS_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as RecentTripEntry[];
  } catch {
    return [];
  }
}

export function recordRecentTrip(entry: Omit<RecentTripEntry, "visited_at">): void {
  if (typeof window === "undefined") return;
  const current = getRecentTrips().filter((t) => t.id !== entry.id);
  const updated: RecentTripEntry[] = [
    { ...entry, visited_at: new Date().toISOString() },
    ...current,
  ].slice(0, 8);
  window.localStorage.setItem(RECENT_TRIPS_KEY, JSON.stringify(updated));
}
