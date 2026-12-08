"use client";

import React from "react";
import { ArrowDownRight, ArrowUpRight, CheckCircle2, Wallet } from "lucide-react";
import { AvatarBadge } from "@/components/AvatarBadge";
import { formatCurrency } from "@/lib/finance";
import type { MemberBalance } from "@/types/tripsplit";

interface LiveBalancesBarProps {
  balances: MemberBalance[];
  currency: string;
  activeMemberId?: string | null;
  onOpenSettlement?: () => void;
}

export function LiveBalancesBar({
  balances,
  currency,
  activeMemberId,
  onOpenSettlement,
}: LiveBalancesBarProps) {
  return (
    <section
      aria-label="Live Running Balances"
      className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs"
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            <Wallet className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
              Live Running Balances
            </h2>
          </div>
        </div>
        {onOpenSettlement && (
          <button
            type="button"
            onClick={onOpenSettlement}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
          >
            View Settlement Plan →
          </button>
        )}
      </div>

      <div className="flex gap-2.5 overflow-x-auto pb-1">
        {balances.map((b) => {
          const isPositive = b.netBalance > 0;
          const isNegative = b.netBalance < 0;
          const isMe = b.memberId === activeMemberId;

          return (
            <div
              key={b.memberId}
              className={`flex min-w-[175px] shrink-0 items-center gap-2.5 rounded-xl border px-3 py-2 transition ${
                isMe
                  ? "border-indigo-300 bg-indigo-50/40 ring-1 ring-indigo-200"
                  : "border-slate-200 bg-slate-50/60"
              }`}
            >
              <AvatarBadge
                name={b.displayName}
                color={b.avatarColor}
                size="sm"
                dimmed={b.status === "left"}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1">
                  <span className="truncate text-sm font-semibold text-slate-900">
                    {b.displayName}
                  </span>
                  {isMe && (
                    <span className="rounded bg-indigo-100 px-1 py-0.5 text-[10px] font-semibold text-indigo-700">
                      You
                    </span>
                  )}
                  {b.status === "left" && (
                    <span className="rounded bg-slate-200 px-1 py-0.5 text-[10px] font-medium text-slate-600">
                      Left
                    </span>
                  )}
                </div>

                {isPositive && (
                  <p className="mt-0.5 flex items-center gap-0.5 text-xs font-semibold text-emerald-700">
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                    Gets back {formatCurrency(b.netBalance, currency)}
                  </p>
                )}
                {isNegative && (
                  <p className="mt-0.5 flex items-center gap-0.5 text-xs font-semibold text-rose-600">
                    <ArrowDownRight className="h-3.5 w-3.5 shrink-0" />
                    Owes {formatCurrency(Math.abs(b.netBalance), currency)}
                  </p>
                )}
                {!isPositive && !isNegative && (
                  <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-slate-500">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    Settled
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
