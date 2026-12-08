"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  Copy,
  Link2,
  Map as MapIcon,
  PieChart,
  Plus,
  Radio,
  Receipt,
  RotateCcw,
  Users,
} from "lucide-react";
import { ExpenseModal } from "@/components/ExpenseModal";
import { ExpensesTab } from "@/components/ExpensesTab";
import { LiveBalancesBar } from "@/components/LiveBalancesBar";
import { MembersTab } from "@/components/MembersTab";
import { RoutePlannerTab } from "@/components/RoutePlannerTab";
import { SettlementTab } from "@/components/SettlementTab";
import { computeTripAnalytics } from "@/lib/finance";
import { ensureUserSession, recordRecentTrip } from "@/lib/session";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type {
  ExpenseCategory,
  SplitType,
  TripBundle,
} from "@/types/tripsplit";

type WorkspaceTab = "route" | "expenses" | "members" | "settlement";

interface TripWorkspaceProps {
  tripId: string;
  initialBundle: TripBundle | null;
}

export function TripWorkspace({ tripId, initialBundle }: TripWorkspaceProps) {
  const [bundle, setBundle] = useState<TripBundle | null>(initialBundle);
  const [loading, setLoading] = useState(!initialBundle);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(
    initialBundle?.trip.status === "closed" ? "settlement" : "route"
  );
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [sessionUserId, setSessionUserId] = useState<string | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);
  const [syncPulse, setSyncPulse] = useState(false);

  const refreshBundle = useCallback(async () => {
    try {
      const res = await fetch(`/api/trips/${tripId}`, { cache: "no-store" });
      if (!res.ok) {
        if (res.status === 404) {
          setError("This trip could not be found.");
        }
        return;
      }
      const next = (await res.json()) as TripBundle;
      setBundle(next);
      setSyncPulse(true);
      setTimeout(() => setSyncPulse(false), 700);
    } catch {
      // keep existing bundle on transient offline blip
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const session = ensureUserSession();
      setSessionUserId(session.userId);
      if (!initialBundle) {
        void refreshBundle();
      }
    });
    return () => {
      active = false;
    };
  }, [initialBundle, refreshBundle]);

  // Record in local recent trips
  useEffect(() => {
    if (!bundle) return;
    recordRecentTrip({
      id: bundle.trip.id,
      name: bundle.trip.name,
      origin: bundle.trip.origin,
      destination: bundle.trip.destination,
      join_code: bundle.trip.join_code,
      status: bundle.trip.status,
    });
  }, [bundle]);

  const storageMode = bundle?.storage_mode;

  // Real-time sync: Supabase Realtime OR local SSE EventSource
  useEffect(() => {
    if (!storageMode) return;

    if (storageMode === "supabase") {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) return;

      const channel = supabase
        .channel(`trip-sync-${tripId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "trips", filter: `id=eq.${tripId}` },
          () => refreshBundle()
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "trip_members", filter: `trip_id=eq.${tripId}` },
          () => refreshBundle()
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "route_stops", filter: `trip_id=eq.${tripId}` },
          () => refreshBundle()
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "expenses", filter: `trip_id=eq.${tripId}` },
          () => refreshBundle()
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "expense_splits" },
          () => refreshBundle()
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }

    const es = new EventSource(`/api/trips/${tripId}/events`);
    es.addEventListener("trip_update", () => {
      refreshBundle();
    });

    return () => {
      es.close();
    };
  }, [storageMode, tripId, refreshBundle]);

  const analytics = useMemo(() => {
    if (!bundle) return null;
    return computeTripAnalytics(bundle.trip, bundle.members, bundle.expenses);
  }, [bundle]);

  const activeMember = useMemo(() => {
    if (!bundle) return null;
    if (selectedMemberId) {
      const explicit = bundle.members.find((m) => m.id === selectedMemberId);
      if (explicit) return explicit;
    }
    if (sessionUserId) {
      const matched = bundle.members.find((m) => m.user_id === sessionUserId);
      if (matched) return matched;
    }
    return bundle.members[0] ?? null;
  }, [bundle, selectedMemberId, sessionUserId]);

  const isAdmin = activeMember?.role === "admin" || (bundle?.members.length ?? 0) <= 1;

  const mutateApi = async (
    url: string,
    method: "POST" | "PATCH" | "DELETE",
    body?: unknown
  ) => {
    const res = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = (await res.json()) as TripBundle & { error?: string };
    if (!res.ok) {
      throw new Error(data.error || "Request failed");
    }
    setBundle(data);
    return data;
  };

  const handleResetDemo = async () => {
    setResettingDemo(true);
    try {
      const res = await fetch("/api/trips/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset" }),
      });
      if (res.ok) {
        const fresh = (await res.json()) as TripBundle;
        setBundle(fresh);
        setActiveTab("route");
      }
    } finally {
      setResettingDemo(false);
    }
  };

  const copyCode = async () => {
    if (!bundle) return;
    try {
      await navigator.clipboard.writeText(bundle.trip.join_code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore
    }
  };

  const copyInviteUrl = async () => {
    if (!bundle || typeof window === "undefined") return;
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/join/${bundle.trip.join_code}`
      );
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-7xl space-y-5 p-4 sm:p-6">
        <div className="h-24 animate-pulse rounded-2xl bg-slate-200/80" />
        <div className="h-20 animate-pulse rounded-2xl bg-slate-200/70" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-96 animate-pulse rounded-2xl bg-slate-200/70 lg:col-span-7" />
          <div className="h-96 animate-pulse rounded-2xl bg-slate-200/70 lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (error || !bundle || !analytics) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center p-6 text-center">
        <span className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
          <AlertTriangle className="h-6 w-6" />
        </span>
        <h1 className="text-xl font-bold text-slate-900">Trip Not Found</h1>
        <p className="mt-1 text-sm text-slate-600">
          {error ?? "The requested trip does not exist or may have been deleted."}
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to TripSplit Home
        </Link>
      </div>
    );
  }

  const isClosed = bundle.trip.status === "closed";

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      {/* Top Header */}
      <header className="no-print border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                <Link
                  href="/"
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Trips
                </Link>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    isClosed
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-indigo-50 text-indigo-700"
                  }`}
                >
                  {isClosed ? "Closed & Settled" : "Active Trip"}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition ${
                    syncPulse
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  <Radio className="h-3 w-3 text-emerald-500" />
                  {bundle.storage_mode === "supabase" ? "Supabase Realtime" : "Live Sync"}
                </span>
              </div>

              <h1 className="truncate text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
                {bundle.trip.name}
              </h1>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span className="font-semibold text-slate-800">
                  {bundle.trip.origin} → {bundle.trip.destination}
                </span>
                <span>·</span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  {bundle.trip.start_date} to {bundle.trip.end_date}
                </span>
                <span>·</span>
                <span>Currency: {bundle.trip.base_currency}</span>
              </p>
            </div>

            {/* Right Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={copyCode}
                title="Copy 6-character join code"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                <span className="text-slate-400">Code:</span>
                <span className="font-mono font-bold tracking-wider">
                  {bundle.trip.join_code}
                </span>
                {copiedCode ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-slate-400" />
                )}
              </button>

              <button
                type="button"
                onClick={copyInviteUrl}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Link2 className="h-3.5 w-3.5 text-indigo-600" />
                {copiedInvite ? "Copied Link!" : "Invite Link"}
              </button>

              {bundle.trip.is_demo && (
                <button
                  type="button"
                  onClick={handleResetDemo}
                  disabled={resettingDemo}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {resettingDemo ? "Resetting..." : "Reset Demo Data"}
                </button>
              )}

              {!isClosed && (
                <button
                  type="button"
                  onClick={() => setExpenseModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
                >
                  <Plus className="h-4 w-4" />
                  Add Expense
                </button>
              )}
            </div>
          </div>

          {/* Navigation Tabs + Active Member Switcher */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <nav className="flex gap-1 overflow-x-auto" aria-label="Trip sections">
              {[
                {
                  id: "route" as const,
                  label: `Route & Map (${bundle.stops.length})`,
                  icon: MapIcon,
                },
                {
                  id: "expenses" as const,
                  label: `Expenses (${bundle.expenses.length})`,
                  icon: Receipt,
                },
                {
                  id: "members" as const,
                  label: `Group (${bundle.members.length})`,
                  icon: Users,
                },
                {
                  id: "settlement" as const,
                  label: isClosed ? "Final Settlement" : "Settlement & Analytics",
                  icon: PieChart,
                },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                      active
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500">Acting as:</span>
              <select
                aria-label="Acting as trip member"
                value={activeMember?.id ?? ""}
                onChange={(e) => setSelectedMemberId(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500"
              >
                {bundle.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name} ({m.role === "admin" ? "Admin" : "Member"})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl space-y-5 px-4 pt-5 sm:px-6">
        {/* Persistent Live Balances Strip */}
        <LiveBalancesBar
          balances={analytics.memberBalances}
          currency={bundle.trip.base_currency}
          activeMemberId={activeMember?.id}
          onOpenSettlement={() => setActiveTab("settlement")}
        />

        {activeTab === "route" && (
          <RoutePlannerTab
            tripId={bundle.trip.id}
            stops={bundle.stops}
            isClosed={isClosed}
            onInsertStop={async (payload) => {
              await mutateApi(`/api/trips/${tripId}/stops`, "POST", payload);
            }}
            onUpdateStop={async (payload) => {
              await mutateApi(`/api/trips/${tripId}/stops`, "PATCH", {
                action: "update",
                ...payload,
              });
            }}
            onDeleteStop={async (stopId) => {
              await mutateApi(
                `/api/trips/${tripId}/stops?stopId=${encodeURIComponent(stopId)}`,
                "DELETE"
              );
            }}
            onReorderStops={async (orderedStopIds) => {
              await mutateApi(`/api/trips/${tripId}/stops`, "PATCH", {
                action: "reorder",
                ordered_stop_ids: orderedStopIds,
              });
            }}
          />
        )}

        {activeTab === "expenses" && (
          <ExpensesTab
            trip={bundle.trip}
            members={bundle.members}
            expenses={bundle.expenses}
            isClosed={isClosed}
            onOpenAddModal={() => setExpenseModalOpen(true)}
            onDeleteExpense={async (expenseId) => {
              await mutateApi(
                `/api/trips/${tripId}/expenses?expenseId=${encodeURIComponent(expenseId)}`,
                "DELETE"
              );
            }}
          />
        )}

        {activeTab === "members" && (
          <MembersTab
            trip={bundle.trip}
            members={bundle.members}
            activeMember={activeMember}
            onSelectActiveMember={(id) => setSelectedMemberId(id)}
            onAddMember={async (payload) => {
              await mutateApi(`/api/trips/${tripId}/members`, "POST", payload);
            }}
            onUpdateMember={async (payload) => {
              await mutateApi(`/api/trips/${tripId}/members`, "PATCH", payload);
            }}
            onRemoveMember={async (memberId) => {
              await mutateApi(
                `/api/trips/${tripId}/members?memberId=${encodeURIComponent(memberId)}`,
                "DELETE"
              );
            }}
          />
        )}

        {activeTab === "settlement" && (
          <SettlementTab
            trip={bundle.trip}
            members={bundle.members}
            expenses={bundle.expenses}
            analytics={analytics}
            isAdmin={isAdmin}
            onToggleTripStatus={async (nextStatus) => {
              await mutateApi(`/api/trips/${tripId}`, "PATCH", { status: nextStatus });
            }}
          />
        )}
      </main>

      {/* Quick Expense Modal */}
      {expenseModalOpen && (
        <ExpenseModal
          open={expenseModalOpen}
          onClose={() => setExpenseModalOpen(false)}
          trip={bundle.trip}
          members={bundle.members}
          defaultPayerId={activeMember?.id}
          onSubmit={async (payload: {
            title: string;
            amount: number;
            category: ExpenseCategory;
            expense_date: string;
            paid_by_member_id: string;
            split_type: SplitType;
            is_upfront_fixed: boolean;
            participant_member_ids?: string[];
            exact_splits?: { member_id: string; owed_amount: number }[];
          }) => {
            await mutateApi(`/api/trips/${tripId}/expenses`, "POST", {
              ...payload,
              created_by_user_id: activeMember?.user_id ?? null,
            });
          }}
        />
      )}
    </div>
  );
}
