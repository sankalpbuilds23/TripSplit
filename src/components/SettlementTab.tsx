"use client";

import React, { useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Lock,
  PieChart as PieChartIcon,
  Printer,
  Receipt,
  RefreshCw,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AvatarBadge } from "@/components/AvatarBadge";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { exportExpensesToCsv } from "@/lib/export";
import {
  formatCurrency,
  formatSettlementSummaryText,
  fromMinorUnits,
} from "@/lib/finance";
import type { Expense, Trip, TripAnalytics, TripMember } from "@/types/tripsplit";

interface SettlementTabProps {
  trip: Trip;
  members: TripMember[];
  expenses: Expense[];
  analytics: TripAnalytics;
  isAdmin: boolean;
  onToggleTripStatus: (nextStatus: "active" | "closed") => Promise<void>;
}

export function SettlementTab({
  trip,
  members,
  expenses,
  analytics,
  isAdmin,
  onToggleTripStatus,
}: SettlementTabProps) {
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [confirmingClose, setConfirmingClose] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const handleCopySummary = async () => {
    const text = formatSettlementSummaryText(trip, analytics);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleStatusChange = async (nextStatus: "active" | "closed") => {
    setUpdatingStatus(true);
    try {
      await onToggleTripStatus(nextStatus);
      setConfirmingClose(false);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const categoryChartData = analytics.categoryBreakdown.map((item) => ({
    name: item.label,
    value: fromMinorUnits(item.amount),
    rawAmount: item.amount,
    percentage: item.percentage,
    color: EXPENSE_CATEGORIES[item.category].color,
  }));

  const dailyChartData = analytics.dailyTrend.map((d) => ({
    day: d.dayLabel,
    date: d.date,
    Spend: fromMinorUnits(d.amount),
    rawAmount: d.amount,
  }));

  const paidVsConsumedData = analytics.memberBalances.map((b) => ({
    name: b.displayName,
    Paid: fromMinorUnits(b.totalPaid),
    Consumed: fromMinorUnits(b.totalConsumed),
  }));

  return (
    <div className="space-y-6">
      {/* Banner / Close Trip Control */}
      <div
        className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 shadow-xs ${
          trip.status === "closed"
            ? "border-emerald-200 bg-gradient-to-r from-emerald-50 via-white to-indigo-50"
            : "border-slate-200 bg-white"
        }`}
      >
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-900">
              {trip.status === "closed"
                ? "Final Trip Analysis & Debt-Simplified Settlement"
                : "Live Settlement Preview & Trip Analytics"}
            </h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                trip.status === "closed"
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-indigo-50 text-indigo-700"
              }`}
            >
              {trip.status === "closed" ? "Trip Closed & Settled" : "Active Trip (Live)"}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            All numbers computed deterministically in integer minor units (paise/cents). Circular debts are automatically eliminated.
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {copiedSummary ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedSummary ? "Copied Summary!" : "Copy Settlement Summary"}
          </button>

          <button
            type="button"
            onClick={() => exportExpensesToCsv(trip, members, expenses)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>

          {isAdmin && trip.status === "active" && !confirmingClose && (
            <button
              type="button"
              onClick={() => setConfirmingClose(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700"
            >
              <Lock className="h-3.5 w-3.5" />
              Close Trip & Settle
            </button>
          )}

          {isAdmin && trip.status === "closed" && (
            <button
              type="button"
              disabled={updatingStatus}
              onClick={() => handleStatusChange("active")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reopen Trip
            </button>
          )}
        </div>
      </div>

      {/* Confirmation Banner */}
      {confirmingClose && (
        <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
          <p className="text-xs font-medium text-amber-900">
            Closing the trip locks route edits and new expenses, and finalizes the settlement plan. You can reopen anytime as Admin.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmingClose(false)}
              className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={updatingStatus}
              onClick={() => handleStatusChange("closed")}
              className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              {updatingStatus ? "Closing..." : "Confirm Close & Settle"}
            </button>
          </div>
        </div>
      )}

      {/* 1. KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <TrendingUp className="h-3.5 w-3.5 text-indigo-600" />
            Total Trip Spend
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900">
            {formatCurrency(analytics.totalSpend, trip.base_currency)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Users className="h-3.5 w-3.5 text-emerald-600" />
            Avg Per Person
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900">
            {formatCurrency(analytics.averagePerMember, trip.base_currency)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Receipt className="h-3.5 w-3.5 text-amber-600" />
            Total Expenses
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900">
            {analytics.expenseCount}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <CalendarDays className="h-3.5 w-3.5 text-sky-600" />
            Active Days
          </p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900">
            {analytics.activeDays}
          </p>
        </div>
      </div>

      {/* 2. Minimum-Transaction Settlement Plan */}
      <div className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Minimum-Transaction Settlement Plan
            </h3>
            <p className="text-xs text-slate-500">
              Greedy min-cash-flow simplification: {analytics.settlements.length} transfer
              {analytics.settlements.length === 1 ? "" : "s"} needed to settle all{" "}
              {members.length} members.
            </p>
          </div>
          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            {analytics.settlements.length} Transfer{analytics.settlements.length === 1 ? "" : "s"}
          </span>
        </div>

        {analytics.settlements.length === 0 ? (
          <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
            <span>Everyone is completely settled! Zero transfers needed.</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {analytics.settlements.map((transfer, idx) => (
              <div
                key={`${transfer.fromMemberId}-${transfer.toMemberId}-${idx}`}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <AvatarBadge
                    name={transfer.fromName}
                    color={transfer.fromColor}
                    size="sm"
                  />
                  <span className="truncate text-sm font-bold text-slate-900">
                    {transfer.fromName}
                  </span>
                </div>

                <div className="flex shrink-0 flex-col items-center">
                  <span className="rounded-full bg-emerald-100 px-3 py-0.5 text-xs font-bold text-emerald-800">
                    pays {formatCurrency(transfer.amount, trip.base_currency)}
                  </span>
                  <ArrowRight className="mt-1 h-4 w-4 text-slate-400" />
                </div>

                <div className="flex min-w-0 items-center justify-end gap-2.5">
                  <span className="truncate text-sm font-bold text-slate-900">
                    {transfer.toName}
                  </span>
                  <AvatarBadge
                    name={transfer.toName}
                    color={transfer.toColor}
                    size="sm"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Charts Row: Category Donut + Day-Wise Trend */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Category Breakdown */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="mb-1 flex items-center gap-2 text-sm font-bold text-slate-900">
            <PieChartIcon className="h-4 w-4 text-indigo-600" />
            Category-Wise Breakdown
          </h3>
          <p className="mb-4 text-xs text-slate-500">
            Spend share across stay, food, transport, activities, and more.
          </p>

          {categoryChartData.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-400">
              Add expenses to see category distribution.
            </p>
          ) : (
            <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryChartData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={78}
                      paddingAngle={3}
                    >
                      {categoryChartData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(_val, _name, item) =>
                        formatCurrency(item?.payload?.rawAmount ?? 0, trip.base_currency)
                      }
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2.5">
                {analytics.categoryBreakdown.map((item) => (
                  <div key={item.category} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">{item.label}</span>
                      <span className="font-bold text-slate-900">
                        {formatCurrency(item.amount, trip.base_currency)} ({item.percentage}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${item.percentage}%`,
                          backgroundColor: EXPENSE_CATEGORIES[item.category].color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Day-Wise Spending Trend */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="mb-1 flex items-center gap-2 text-sm font-bold text-slate-900">
            <CalendarDays className="h-4 w-4 text-amber-600" />
            Day-Wise Spending Trend
          </h3>
          <p className="mb-4 text-xs text-slate-500">
            Daily trip expenditure across {trip.start_date} → {trip.end_date}.
          </p>

          {dailyChartData.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-400">
              No daily spending data yet.
            </p>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#64748B" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748B" }} />
                  <Tooltip
                    formatter={(_val, _name, item) => [
                      formatCurrency(item?.payload?.rawAmount ?? 0, trip.base_currency),
                      "Spend",
                    ]}
                    labelFormatter={(label, payload) =>
                      `${label} (${payload?.[0]?.payload?.date ?? ""})`
                    }
                  />
                  <Bar dataKey="Spend" fill="#4F46E5" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* 4. Paid vs Consumed Comparison Chart + Table */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="mb-1 text-sm font-bold text-slate-900">
          Paid vs. Actual Share Consumed
        </h3>
        <p className="mb-4 text-xs text-slate-500">
          Compares upfront payments against each member&apos;s true consumed share (respecting late joiners & subset splits).
        </p>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-60 w-full lg:col-span-6">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={paidVsConsumedData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#334155" }} />
                <YAxis tick={{ fontSize: 11, fill: "#64748B" }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Bar dataKey="Paid" fill="#4F46E5" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Consumed" fill="#F59E0B" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto lg:col-span-6">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="pb-2 font-semibold">Member</th>
                  <th className="pb-2 text-right font-semibold">Total Paid</th>
                  <th className="pb-2 text-right font-semibold">Consumed</th>
                  <th className="pb-2 text-right font-semibold">Net Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analytics.memberBalances.map((b) => (
                  <tr key={b.memberId}>
                    <td className="py-2.5">
                      <div className="flex items-center gap-2">
                        <AvatarBadge
                          name={b.displayName}
                          color={b.avatarColor}
                          size="xs"
                          dimmed={b.status === "left"}
                        />
                        <span className="font-semibold text-slate-900">
                          {b.displayName}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 text-right font-medium text-slate-700">
                      {formatCurrency(b.totalPaid, trip.base_currency)}
                    </td>
                    <td className="py-2.5 text-right font-medium text-slate-700">
                      {formatCurrency(b.totalConsumed, trip.base_currency)}
                    </td>
                    <td
                      className={`py-2.5 text-right font-bold ${
                        b.netBalance > 0
                          ? "text-emerald-700"
                          : b.netBalance < 0
                            ? "text-rose-600"
                            : "text-slate-500"
                      }`}
                    >
                      {b.netBalance > 0
                        ? `+${formatCurrency(b.netBalance, trip.base_currency)}`
                        : formatCurrency(b.netBalance, trip.base_currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
