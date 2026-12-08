"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Compass,
  GitBranch,
  LogIn,
  Mail,
  MapPin,
  Plus,
  Rocket,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { AVATAR_COLORS, CURRENCIES, TRAVEL_MODES } from "@/lib/constants";
import {
  ensureUserSession,
  getRecentTrips,
  saveStoredSession,
  type RecentTripEntry,
} from "@/lib/session";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { TravelMode, TripBundle } from "@/types/tripsplit";

export default function HomePage() {
  const router = useRouter();
  const [recentTrips, setRecentTrips] = useState<RecentTripEntry[]>([]);
  const [launchingDemo, setLaunchingDemo] = useState(false);

  // Create Trip Form
  const [creatorName, setCreatorName] = useState("");
  const [tripName, setTripName] = useState("");
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [startDate, setStartDate] = useState("2026-12-10");
  const [endDate, setEndDate] = useState("2026-12-15");
  const [currency, setCurrency] = useState("INR");
  const [initialMode, setInitialMode] = useState<TravelMode>("train");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Join Code Form
  const [joinCodeInput, setJoinCodeInput] = useState("");

  // Optional Supabase Auth (Email Magic Link / Google)
  const [authEmail, setAuthEmail] = useState("");
  const [authStatus, setAuthStatus] = useState<string | null>(null);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const supabaseAvailable = isSupabaseConfigured();

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const session = ensureUserSession();
      if (session.displayName && session.displayName !== "Traveler") {
        setCreatorName(session.displayName);
      }
      setRecentTrips(getRecentTrips());

      if (supabaseAvailable) {
        const supabase = getSupabaseBrowserClient();
        supabase?.auth.getUser().then(({ data }) => {
          if (!active) return;
          if (data.user?.email) {
            setSignedInEmail(data.user.email);
            const inferredName =
              data.user.user_metadata?.full_name || data.user.email.split("@")[0];
            saveStoredSession({
              userId: data.user.id,
              displayName: inferredName,
              avatarColor: session.avatarColor,
              email: data.user.email,
            });
            setCreatorName((prev) => prev || inferredName);
          }
        });
      }
    });
    return () => {
      active = false;
    };
  }, [supabaseAvailable]);

  const handleLaunchDemo = async () => {
    setLaunchingDemo(true);
    try {
      const res = await fetch("/api/trips/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "launch" }),
      });
      if (!res.ok) throw new Error("Failed to launch demo trip");
      const bundle = (await res.json()) as TripBundle;
      router.push(`/trip/${bundle.trip.id}`);
    } catch {
      setLaunchingDemo(false);
    }
  };

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      const nameToUse = creatorName.trim() || "Trip Admin";
      const session = ensureUserSession(nameToUse);
      saveStoredSession({
        ...session,
        displayName: nameToUse,
        avatarColor: session.avatarColor || AVATAR_COLORS[0],
      });

      const res = await fetch("/api/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: tripName.trim(),
          origin: origin.trim(),
          destination: destination.trim(),
          start_date: startDate,
          end_date: endDate,
          base_currency: currency,
          creator_user_id: session.userId,
          creator_name: nameToUse,
          creator_color: session.avatarColor,
          initial_travel_mode: initialMode,
        }),
      });
      const data = (await res.json()) as TripBundle & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Failed to create trip");
      }
      router.push(`/trip/${data.trip.id}`);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Failed to create trip");
      setCreating(false);
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCodeInput.trim().toUpperCase();
    if (!cleaned) return;
    router.push(`/join/${encodeURIComponent(cleaned)}`);
  };

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !authEmail.trim()) return;
    setAuthStatus("Sending magic link...");
    const { error } = await supabase.auth.signInWithOtp({
      email: authEmail.trim(),
      options: {
        emailRedirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
      },
    });
    setAuthStatus(
      error ? error.message : "Check your email for the TripSplit sign-in link!"
    );
  };

  const handleGoogleSignIn = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: typeof window !== "undefined" ? window.location.origin : undefined,
      },
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navbar */}
      <nav className="border-b border-slate-200 bg-white/90 backdrop-blur-xs">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <Compass className="h-5 w-5" />
            </span>
            <div>
              <span className="text-lg font-extrabold tracking-tight text-slate-900">
                TripSplit
              </span>
              <span className="ml-2 hidden rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 sm:inline-block">
                Collaborative Trip & Smart Settlement
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {signedInEmail && (
              <span className="hidden rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 sm:inline-block">
                Signed in: {signedInEmail}
              </span>
            )}
            <button
              type="button"
              onClick={handleLaunchDemo}
              disabled={launchingDemo}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
            >
              <Rocket className="h-3.5 w-3.5" />
              {launchingDemo ? "Loading Demo..." : "Launch Live Demo Trip"}
            </button>
          </div>
        </div>
      </nav>

      <main className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:px-6 sm:py-12">
        {/* Hero */}
        <section className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
              <Sparkles className="h-3.5 w-3.5" />
              Multi-Stop Routes · Late-Joiner Fairness · Min-Transfer Settlements
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl sm:leading-[1.1]">
              Plan real group trips.{" "}
              <span className="text-indigo-600">Settle every paisa fairly.</span>
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">
              Build multi-stop itineraries with trains, cabs, buses, and flights. Track upfront bookings and shared expenses with automatic late-joiner & early-leaver filtering, deterministic minor-unit rounding, and debt-simplified settlements.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleLaunchDemo}
                disabled={launchingDemo}
                className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-md shadow-indigo-600/20 transition hover:bg-indigo-700 disabled:opacity-60"
              >
                <Rocket className="h-4 w-4" />
                {launchingDemo ? "Opening Rajasthan Trip..." : "Launch Live Demo Trip (Rajasthan)"}
              </button>

              <a
                href="#create-trip"
                className="inline-flex items-center gap-2 rounded-2xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
              >
                <Plus className="h-4 w-4 text-indigo-600" />
                Create Your Trip
              </a>
            </div>

            {/* 3 Core Highlights */}
            <div className="grid grid-cols-1 gap-3 pt-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
                <GitBranch className="mb-1.5 h-4 w-4 text-amber-600" />
                <p className="text-xs font-bold text-slate-900">Mid-Route Insertion</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Add stops like Ajmer between Jaipur & Pushkar with travel modes & Leaflet map.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
                <Users className="mb-1.5 h-4 w-4 text-indigo-600" />
                <p className="text-xs font-bold text-slate-900">Late-Joiner Engine</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Day-4 joiners & early leavers are filtered deterministically by expense date.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
                <ShieldCheck className="mb-1.5 h-4 w-4 text-emerald-600" />
                <p className="text-xs font-bold text-slate-900">Zero-Drift Math</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Integer minor-unit rounding & greedy min-cash-flow debt simplification.
                </p>
              </div>
            </div>
          </div>

          {/* Right: Create Trip + Join Code Cards */}
          <div id="create-trip" className="space-y-4 lg:col-span-6">
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <h2 className="text-lg font-bold text-slate-900">Create a New Group Trip</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Frictionless start — no mandatory signup required. Share your 6-char code right away.
              </p>

              <form onSubmit={handleCreateTrip} className="mt-4 space-y-3">
                {createError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                    {createError}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Your Name (Admin) *
                    </label>
                    <input
                      type="text"
                      required
                      value={creatorName}
                      onChange={(e) => setCreatorName(e.target.value)}
                      placeholder="e.g. Aman"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Trip Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={tripName}
                      onChange={(e) => setTripName(e.target.value)}
                      placeholder="e.g. Goa Winter Escape"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Origin *
                    </label>
                    <input
                      type="text"
                      required
                      value={origin}
                      onChange={(e) => setOrigin(e.target.value)}
                      placeholder="e.g. Mumbai"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Destination *
                    </label>
                    <input
                      type="text"
                      required
                      value={destination}
                      onChange={(e) => setDestination(e.target.value)}
                      placeholder="e.g. Goa"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Start Date *
                    </label>
                    <input
                      type="date"
                      required
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      End Date *
                    </label>
                    <input
                      type="date"
                      required
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Base Currency
                    </label>
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                    >
                      {CURRENCIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code} ({c.symbol}) — {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Primary Travel Mode
                    </label>
                    <select
                      value={initialMode}
                      onChange={(e) => setInitialMode(e.target.value as TravelMode)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                    >
                      {(Object.keys(TRAVEL_MODES) as TravelMode[]).map((m) => (
                        <option key={m} value={m}>
                          {TRAVEL_MODES[m].label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={creating}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
                >
                  <Plus className="h-4 w-4" />
                  {creating ? "Creating Trip..." : "Create Trip & Get Join Code"}
                </button>
              </form>
            </div>

            {/* Join Existing Trip via 6-Char Code */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Have an invite code?
                </h3>
                <p className="text-xs text-slate-500">
                  Enter the 6-character code (try <span className="font-mono font-bold text-indigo-600">RAJ626</span> for demo).
                </p>
              </div>
              <form onSubmit={handleJoinSubmit} className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={8}
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="RAJ626"
                  className="w-28 rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm font-bold uppercase tracking-wider text-slate-900 outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Join
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          </div>
        </section>

        {/* Recent Trips + Optional Supabase Account Sign-in */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {recentTrips.length > 0 && (
            <div className="space-y-3 lg:col-span-8">
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
                Your Recent Trips
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {recentTrips.map((t) => (
                  <Link
                    key={t.id}
                    href={`/trip/${t.id}`}
                    className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs transition hover:border-indigo-300 hover:shadow-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-bold text-slate-900">
                          {t.name}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            t.status === "closed"
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-indigo-50 text-indigo-700"
                          }`}
                        >
                          {t.status}
                        </span>
                      </div>
                      <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                        <MapPin className="h-3 w-3" />
                        {t.origin} → {t.destination} ·{" "}
                        <span className="font-mono font-semibold">{t.join_code}</span>
                      </p>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                  </Link>
                ))}
              </div>
            </div>
          )}

          {supabaseAvailable && !signedInEmail && (
            <div
              className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-xs ${
                recentTrips.length > 0 ? "lg:col-span-4" : "lg:col-span-12"
              }`}
            >
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <LogIn className="h-4 w-4 text-indigo-600" />
                Optional Account Sign-In
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Sign in with Email Magic Link or Google to sync your identity across devices.
              </p>
              <form onSubmit={handleMagicLink} className="mt-3 flex gap-2">
                <input
                  type="email"
                  required
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Link
                </button>
              </form>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Continue with Google
              </button>
              {authStatus && (
                <p className="mt-2 text-xs font-medium text-indigo-700">{authStatus}</p>
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
