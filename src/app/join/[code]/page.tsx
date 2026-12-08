"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  MapPin,
  Users,
} from "lucide-react";
import { AvatarBadge } from "@/components/AvatarBadge";
import { AVATAR_COLORS } from "@/lib/constants";
import { ensureUserSession, saveStoredSession } from "@/lib/session";
import type { TripBundle } from "@/types/tripsplit";

export default function JoinTripPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = (params?.code ?? "").toString().toUpperCase();

  const [bundle, setBundle] = useState<TripBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState("");
  const [avatarColor, setAvatarColor] = useState(AVATAR_COLORS[0]);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    const id = window.setTimeout(() => {
      const session = ensureUserSession();
      if (session.displayName && session.displayName !== "Traveler") {
        setDisplayName(session.displayName);
      }
      setAvatarColor(session.avatarColor);
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    if (!code) return;
    let cancelled = false;
    async function lookup() {
      setLoading(true);
      try {
        const res = await fetch(`/api/trips/join/${encodeURIComponent(code)}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          const data = (await res.json()) as { error?: string };
          if (!cancelled) setError(data.error || "Invalid join code");
          return;
        }
        const data = (await res.json()) as TripBundle;
        if (!cancelled) setBundle(data);
      } catch {
        if (!cancelled) setError("Could not reach TripSplit server.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    lookup();
    return () => {
      cancelled = true;
    };
  }, [code]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim() || !bundle) return;
    setJoining(true);
    setError(null);
    try {
      const session = ensureUserSession(displayName.trim());
      saveStoredSession({ ...session, displayName: displayName.trim(), avatarColor });

      // Default join timestamp: today if within trip dates, else today's ISO timestamp
      const res = await fetch(`/api/trips/join/${encodeURIComponent(code)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: session.userId,
          display_name: displayName.trim(),
          avatar_color: avatarColor,
          joined_at: new Date().toISOString(),
        }),
      });
      const data = (await res.json()) as { bundle?: TripBundle; error?: string };
      if (!res.ok || !data.bundle) {
        throw new Error(data.error || "Failed to join trip");
      }
      router.push(`/trip/${data.bundle.trip.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to join trip");
      setJoining(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="h-72 w-full max-w-md animate-pulse rounded-3xl bg-slate-200/80" />
      </div>
    );
  }

  if (error && !bundle) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <span className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
          <AlertCircle className="h-6 w-6" />
        </span>
        <h1 className="text-xl font-bold text-slate-900">Invite Code Not Found</h1>
        <p className="mt-1 text-sm text-slate-600">{error}</p>
        <Link
          href="/"
          className="mt-5 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Back to Home
        </Link>
      </div>
    );
  }

  if (!bundle) return null;

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4 sm:p-6">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl">
        <div className="bg-gradient-to-br from-indigo-600 to-indigo-700 p-6 text-white">
          <span className="inline-block rounded-full bg-white/15 px-3 py-0.5 text-xs font-semibold">
            Join Code: {bundle.trip.join_code}
          </span>
          <h1 className="mt-2 text-2xl font-extrabold">{bundle.trip.name}</h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-indigo-100">
            <MapPin className="h-4 w-4" />
            {bundle.trip.origin} → {bundle.trip.destination}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-indigo-100">
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5" />
              {bundle.trip.start_date} – {bundle.trip.end_date}
            </span>
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5" />
              {bundle.members.length} members
            </span>
          </div>
        </div>

        <form onSubmit={handleJoin} className="space-y-4 p-6">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div>
            <p className="mb-2 text-xs font-semibold text-slate-500">
              Current Group Members
            </p>
            <div className="flex flex-wrap gap-1.5">
              {bundle.members.map((m) => (
                <span
                  key={m.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 py-0.5 pl-1 pr-2.5 text-xs font-medium text-slate-700"
                >
                  <AvatarBadge name={m.display_name} color={m.avatar_color} size="xs" />
                  {m.display_name}
                </span>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Your Display Name *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Neha"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">
              Choose Avatar Color
            </span>
            <div className="flex gap-2">
              {AVATAR_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setAvatarColor(c)}
                  className={`h-7 w-7 rounded-full transition ${
                    avatarColor === c ? "ring-2 ring-slate-900 ring-offset-2" : ""
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <p className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
            Joining now records today&apos;s join timestamp automatically. You won&apos;t be charged for earlier trip expenses unless an Admin explicitly includes you.
          </p>

          <button
            type="submit"
            disabled={joining}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
          >
            {joining ? "Joining Trip..." : "Join Trip Now"}
            <ArrowRight className="h-4 w-4" />
          </button>

          <div className="text-center">
            <Link
              href={`/trip/${bundle.trip.id}`}
              className="text-xs font-medium text-slate-500 hover:text-indigo-600"
            >
              Already in this trip? Open workspace directly →
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
