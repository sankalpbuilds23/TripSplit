"use client";

import React, { useMemo, useState } from "react";
import {
  Calendar,
  Download,
  Lock,
  Plus,
  Receipt,
  Search,
  Trash2,
} from "lucide-react";
import { AvatarBadge } from "@/components/AvatarBadge";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { exportExpensesToCsv } from "@/lib/export";
import { formatCurrency, getTripDayNumber } from "@/lib/finance";
import type { Expense, ExpenseCategory, Trip, TripMember } from "@/types/tripsplit";

interface ExpensesTabProps {
  trip: Trip;
  members: TripMember[];
  expenses: Expense[];
  isClosed: boolean;
  onOpenAddModal: () => void;
  onDeleteExpense: (expenseId: string) => Promise<void>;
}

export function ExpensesTab({
  trip,
  members,
  expenses,
  isClosed,
  onOpenAddModal,
  onDeleteExpense,
}: ExpensesTabProps) {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | "all">("all");
  const [onlyUpfront, setOnlyUpfront] = useState(false);

  const memberMap = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  const filteredExpenses = useMemo(() => {
    return expenses.filter((exp) => {
      if (categoryFilter !== "all" && exp.category !== categoryFilter) return false;
      if (onlyUpfront && !exp.is_upfront_fixed) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const payer = memberMap.get(exp.paid_by_member_id)?.display_name.toLowerCase() ?? "";
        if (!exp.title.toLowerCase().includes(q) && !payer.includes(q)) return false;
      }
      return true;
    });
  }, [expenses, categoryFilter, onlyUpfront, search, memberMap]);

  const totalFiltered = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + e.amount, 0),
    [filteredExpenses]
  );

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search expense or payer..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as ExpenseCategory | "all")}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-indigo-500"
          >
            <option value="all">All Categories</option>
            {(Object.keys(EXPENSE_CATEGORIES) as ExpenseCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {EXPENSE_CATEGORIES[cat].label}
              </option>
            ))}
          </select>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={onlyUpfront}
              onChange={(e) => setOnlyUpfront(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
            />
            Upfront Fixed Only
          </label>
        </div>

        <div className="flex items-center gap-2">
          {expenses.length > 0 && (
            <button
              type="button"
              onClick={() => exportExpensesToCsv(trip, members, expenses)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          )}
          {!isClosed && (
            <button
              type="button"
              onClick={onOpenAddModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Expense
            </button>
          )}
        </div>
      </div>

      {/* Expense List or Empty State */}
      {filteredExpenses.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <span className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <Receipt className="h-6 w-6" />
          </span>
          <h3 className="text-base font-semibold text-slate-900">
            {expenses.length === 0
              ? "No expenses yet — log the first one!"
              : "No matching expenses found"}
          </h3>
          <p className="mt-1 max-w-sm text-xs text-slate-500">
            {expenses.length === 0
              ? "Track stays, meals, transport, and upfront bookings. Late joiners are automatically excluded from earlier dates."
              : "Try clearing your search or category filter."}
          </p>
          {expenses.length === 0 && !isClosed && (
            <button
              type="button"
              onClick={onOpenAddModal}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Add First Expense
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1 text-xs font-medium text-slate-500">
            <span>
              Showing {filteredExpenses.length} expense{filteredExpenses.length === 1 ? "" : "s"}
            </span>
            <span className="font-semibold text-slate-800">
              Subtotal: {formatCurrency(totalFiltered, trip.base_currency)}
            </span>
          </div>

          {filteredExpenses.map((expense) => {
            const payer = memberMap.get(expense.paid_by_member_id);
            const catCfg = EXPENSE_CATEGORIES[expense.category];
            const dayNum = getTripDayNumber(trip.start_date, expense.expense_date);

            return (
              <div
                key={expense.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-slate-300"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <AvatarBadge
                      name={payer?.display_name ?? "?"}
                      color={payer?.avatar_color ?? "#64748B"}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-sm font-bold text-slate-900">
                          {expense.title}
                        </h3>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${catCfg.badgeClass}`}
                        >
                          {catCfg.label}
                        </span>
                        {expense.is_upfront_fixed && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700">
                            <Lock className="h-3 w-3" />
                            Upfront Fixed
                          </span>
                        )}
                      </div>

                      <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>
                          Paid by{" "}
                          <strong className="text-slate-800">
                            {payer?.display_name ?? "Unknown"}
                          </strong>
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          Day {dayNum} ({expense.expense_date})
                        </span>
                        <span>·</span>
                        <span className="capitalize">{expense.split_type} split</span>
                      </p>

                      {/* Participant Share Pills */}
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {expense.splits.map((split) => {
                          const m = memberMap.get(split.member_id);
                          const isSelf = split.member_id === expense.paid_by_member_id;
                          return (
                            <span
                              key={split.id}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-medium ${
                                isSelf
                                  ? "border-indigo-100 bg-indigo-50/60 text-indigo-800"
                                  : "border-slate-200 bg-slate-50 text-slate-700"
                              }`}
                            >
                              <span>{m?.display_name ?? "Member"}</span>
                              <span className="font-semibold">
                                {formatCurrency(split.owed_amount, trip.base_currency)}
                              </span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="text-right">
                      <p className="text-base font-bold text-slate-900">
                        {formatCurrency(expense.amount, trip.base_currency)}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {expense.splits.length} participant
                        {expense.splits.length === 1 ? "" : "s"}
                      </p>
                    </div>
                    {!isClosed && (
                      <button
                        type="button"
                        onClick={() => onDeleteExpense(expense.id)}
                        title="Delete expense"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
