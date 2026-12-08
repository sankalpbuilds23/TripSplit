"use client";

import React, { useState } from "react";
import {
  Check,
  Copy,
  Crown,
  Link2,
  UserMinus,
  UserPlus,
  UserCheck,
  Trash2,
  Eye,
} from "lucide-react";
import { AvatarBadge } from "@/components/AvatarBadge";
import { AVATAR_COLORS } from "@/lib/constants";
import { getTripDayNumber, toDateKey } from "@/lib/finance";
import type { MemberRole, MemberStatus, Trip, TripMember } from "@/types/tripsplit";

interface MembersTabProps {
  trip: Trip;
  members: TripMember[];
  activeMember: TripMember | null;
  onSelectActiveMember: (memberId: string) => void;
  onAddMember: (payload: {
    display_name: string;
    avatar_color: string;
    joined_at: string;
  }) => Promise<void>;
  onUpdateMember: (payload: {
    member_id: string;
    role?: MemberRole;
    status?: MemberStatus;
    joined_at?: string;
    left_at?: string | null;
  }) => Promise<void>;
  onRemoveMember: (memberId: string) => Promise<void>;
}

export function MembersTab({
  trip,
  members,
  activeMember,
  onSelectActiveMember,
  onAddMember,
  onUpdateMember,
  onRemoveMember,
}: MembersTabProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [newName, setNewName] = useState("");
  const [newJoinDate, setNewJoinDate] = useState(trip.start_date);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = activeMember?.role === "admin" || members.length <= 1;

  const inviteUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/join/${trip.join_code}`
      : `/join/${trip.join_code}`;

  const copyText = async (text: string, which: "code" | "link") => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === "code") {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1800);
      } else {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1800);
      }
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setError(null);
    setAdding(true);
    try {
      const color = AVATAR_COLORS[members.length % AVATAR_COLORS.length];
      await onAddMember({
        display_name: newName.trim(),
        avatar_color: color,
        joined_at: `${newJoinDate}T09:00:00.000Z`,
      });
      setNewName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add member");
    } finally {
      setAdding(false);
    }
  };

  const handleMemberAction = async (fn: () => Promise<void>) => {
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Member List & Lifecycle Controls */}
      <div className="space-y-4 lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Trip Group & Dynamic Membership ({members.length})
            </h2>
            <p className="text-xs text-slate-500">
              Admins can backdate join dates or mark members as Left/Inactive so future expenses skip them automatically.
            </p>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        <div className="space-y-3">
          {members.map((member) => {
            const joinDayKey = toDateKey(member.joined_at);
            const leftDayKey = member.left_at ? toDateKey(member.left_at) : "";
            const joinDayNum = getTripDayNumber(trip.start_date, joinDayKey);
            const leftDayNum = leftDayKey ? getTripDayNumber(trip.start_date, leftDayKey) : null;
            const isActiveView = activeMember?.id === member.id;

            return (
              <div
                key={member.id}
                className={`rounded-2xl border bg-white p-4 shadow-xs transition ${
                  isActiveView ? "border-indigo-300 ring-1 ring-indigo-100" : "border-slate-200"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <AvatarBadge
                      name={member.display_name}
                      color={member.avatar_color}
                      size="md"
                      dimmed={member.status === "left"}
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900">
                          {member.display_name}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            member.role === "admin"
                              ? "bg-indigo-50 text-indigo-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {member.role === "admin" && <Crown className="h-3 w-3" />}
                          {member.role === "admin" ? "Trip Admin" : "Member"}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            member.status === "active"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {member.status === "active" ? "Active" : "Left Trip"}
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                        <label className="flex items-center gap-1.5">
                          <span className="text-slate-500">
                            Joined (Day {joinDayNum}):
                          </span>
                          {isAdmin ? (
                            <input
                              type="date"
                              value={joinDayKey}
                              onChange={(e) => {
                                if (!e.target.value) return;
                                handleMemberAction(() =>
                                  onUpdateMember({
                                    member_id: member.id,
                                    joined_at: `${e.target.value}T09:00:00.000Z`,
                                  })
                                );
                              }}
                              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500"
                            />
                          ) : (
                            <span className="font-medium">{joinDayKey}</span>
                          )}
                        </label>

                        {member.status === "left" && (
                          <label className="flex items-center gap-1.5">
                            <span className="text-rose-600">
                              Left {leftDayNum ? `(Day ${leftDayNum})` : ""}:
                            </span>
                            {isAdmin ? (
                              <input
                                type="date"
                                value={leftDayKey}
                                onChange={(e) => {
                                  if (!e.target.value) return;
                                  handleMemberAction(() =>
                                    onUpdateMember({
                                      member_id: member.id,
                                      left_at: `${e.target.value}T18:00:00.000Z`,
                                    })
                                  );
                                }}
                                className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-800 outline-none focus:border-rose-500"
                              />
                            ) : (
                              <span className="font-medium">{leftDayKey}</span>
                            )}
                          </label>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Controls */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!isActiveView && (
                      <button
                        type="button"
                        onClick={() => onSelectActiveMember(member.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                        title="Switch active user view for testing multi-user flows"
                      >
                        <Eye className="h-3 w-3" />
                        Act as {member.display_name}
                      </button>
                    )}

                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            handleMemberAction(() =>
                              onUpdateMember({
                                member_id: member.id,
                                role: member.role === "admin" ? "member" : "admin",
                              })
                            )
                          }
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {member.role === "admin" ? "Demote" : "Make Admin"}
                        </button>

                        {member.status === "active" ? (
                          <button
                            type="button"
                            onClick={() =>
                              handleMemberAction(() =>
                                onUpdateMember({
                                  member_id: member.id,
                                  status: "left",
                                  left_at: `${
                                    trip.start_date <= new Date().toISOString().slice(0, 10) &&
                                    new Date().toISOString().slice(0, 10) <= trip.end_date
                                      ? new Date().toISOString().slice(0, 10)
                                      : trip.end_date
                                  }T18:00:00.000Z`,
                                })
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            <UserMinus className="h-3 w-3" />
                            Mark Left
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              handleMemberAction(() =>
                                onUpdateMember({
                                  member_id: member.id,
                                  status: "active",
                                  left_at: null,
                                })
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                          >
                            <UserCheck className="h-3 w-3" />
                            Reactivate
                          </button>
                        )}

                        {members.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              handleMemberAction(() => onRemoveMember(member.id))
                            }
                            title="Remove member"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Invite Card + Quick Add Member */}
      <div className="space-y-4 lg:col-span-4">
        <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-600 to-indigo-700 p-5 text-white shadow-sm">
          <h3 className="text-sm font-bold uppercase tracking-wider text-indigo-100">
            Invite Friends Anytime
          </h3>
          <p className="mt-1 text-xs text-indigo-100/90">
            Share this code or link. Late joiners automatically get today&apos;s join timestamp and skip earlier expenses.
          </p>

          <div className="mt-4 rounded-xl bg-white/10 p-3 backdrop-blur-xs">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-indigo-200">
              6-Character Join Code
            </span>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="font-mono text-2xl font-bold tracking-widest">
                {trip.join_code}
              </span>
              <button
                type="button"
                onClick={() => copyText(trip.join_code, "code")}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
              >
                {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedCode ? "Copied" : "Copy"}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => copyText(inviteUrl, "link")}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/15 px-3 py-2 text-xs font-semibold text-white transition hover:bg-white/25"
          >
            <Link2 className="h-3.5 w-3.5" />
            {copiedLink ? "Invite Link Copied!" : "Copy Shareable Invite Link"}
          </button>
        </div>

        {/* Add Member Directly */}
        <form
          onSubmit={handleAddMember}
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
        >
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
            <UserPlus className="h-4 w-4 text-indigo-600" />
            Add Member Directly
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Quickly add a traveler or simulate a late joiner by picking their join date.
          </p>

          <div className="mt-3 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Display Name *
              </label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Kabir"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Join Date
              </label>
              <input
                type="date"
                value={newJoinDate}
                onChange={(e) => setNewJoinDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            </div>

            <button
              type="submit"
              disabled={adding}
              className="w-full rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {adding ? "Adding..." : "Add to Trip"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
