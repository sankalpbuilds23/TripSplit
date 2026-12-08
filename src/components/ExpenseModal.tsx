"use client";

import React, { useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, ShieldAlert, X } from "lucide-react";
import { AvatarBadge } from "@/components/AvatarBadge";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import {
  calculateEqualSplits,
  evaluateMemberEligibility,
  formatCurrency,
  fromMinorUnits,
  toMinorUnits,
  validateExactSplits,
} from "@/lib/finance";
import type { ExpenseCategory, SplitType, Trip, TripMember } from "@/types/tripsplit";

interface ExpenseModalProps {
  open: boolean;
  onClose: () => void;
  trip: Trip;
  members: TripMember[];
  defaultPayerId?: string | null;
  onSubmit: (payload: {
    title: string;
    amount: number;
    category: ExpenseCategory;
    expense_date: string;
    paid_by_member_id: string;
    split_type: SplitType;
    is_upfront_fixed: boolean;
    participant_member_ids?: string[];
    exact_splits?: { member_id: string; owed_amount: number }[];
  }) => Promise<void>;
}

export function ExpenseModal({
  open,
  onClose,
  trip,
  members,
  defaultPayerId,
  onSubmit,
}: ExpenseModalProps) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const initialDate =
    trip.start_date <= todayIso && todayIso <= trip.end_date
      ? todayIso
      : trip.start_date;

  const [title, setTitle] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("food");
  const [expenseDate, setExpenseDate] = useState(initialDate);
  const [paidById, setPaidById] = useState(defaultPayerId || members[0]?.id || "");
  const [splitType, setSplitType] = useState<SplitType>("equal");
  const [isUpfrontFixed, setIsUpfrontFixed] = useState(false);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>(() =>
    members
      .filter((m) => evaluateMemberEligibility(m, initialDate, trip.start_date).eligible)
      .map((m) => m.id)
  );
  const [exactInputs, setExactInputs] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Evaluate eligibility whenever expenseDate or members change
  const eligibilityList = useMemo(
    () =>
      members.map((m) =>
        evaluateMemberEligibility(m, expenseDate || trip.start_date, trip.start_date)
      ),
    [members, expenseDate, trip.start_date]
  );

  // Automatically re-apply late-joiner / early-leaver eligibility when expenseDate changes
  const handleDateChange = (nextDate: string) => {
    setExpenseDate(nextDate);
    const eligibleIds = members
      .filter((m) => evaluateMemberEligibility(m, nextDate, trip.start_date).eligible)
      .map((m) => m.id);
    setSelectedMemberIds(eligibleIds);
  };

  const totalMinor = toMinorUnits(amountInput);

  const equalPreviewMap = useMemo(() => {
    const map = new Map<string, number>();
    if (splitType === "equal" && totalMinor > 0 && selectedMemberIds.length > 0) {
      try {
        const splits = calculateEqualSplits(totalMinor, selectedMemberIds);
        splits.forEach((s) => map.set(s.member_id, s.owed_amount));
      } catch {
        // ignore invalid input while typing
      }
    }
    return map;
  }, [splitType, totalMinor, selectedMemberIds]);

  const exactSplitsArray = useMemo(() => {
    return selectedMemberIds.map((id) => ({
      member_id: id,
      owed_amount: toMinorUnits(exactInputs[id] || "0"),
    }));
  }, [selectedMemberIds, exactInputs]);

  const exactValidation = useMemo(() => {
    if (splitType !== "exact") return { valid: true, sum: totalMinor, diff: 0 };
    return validateExactSplits(totalMinor, exactSplitsArray);
  }, [splitType, totalMinor, exactSplitsArray]);

  const toggleParticipant = (memberId: string) => {
    setSelectedMemberIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError("Please enter an expense title.");
      return;
    }
    if (totalMinor <= 0) {
      setError("Please enter a valid amount greater than 0.");
      return;
    }
    if (!paidById) {
      setError("Please select who paid.");
      return;
    }
    if (selectedMemberIds.length === 0) {
      setError("Select at least one participant to split this expense.");
      return;
    }
    if (splitType === "exact" && !exactValidation.valid) {
      setError(
        `Exact split amounts must sum to ${formatCurrency(
          totalMinor,
          trip.base_currency
        )} (difference: ${formatCurrency(Math.abs(exactValidation.diff), trip.base_currency)}).`
      );
      return;
    }

    setSaving(true);
    try {
      await onSubmit({
        title: title.trim(),
        amount: totalMinor,
        category,
        expense_date: expenseDate,
        paid_by_member_id: paidById,
        split_type: splitType,
        is_upfront_fixed: isUpfrontFixed,
        participant_member_ids: splitType === "equal" ? selectedMemberIds : undefined,
        exact_splits: splitType === "exact" ? exactSplitsArray : undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save expense");
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="expense-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6">
        <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 id="expense-modal-title" className="text-lg font-bold text-slate-900">
              Add Shared Expense
            </h2>
            <p className="text-xs text-slate-500">
              Deterministic penny-exact splits with automatic late-joiner & early-leaver filtering.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close expense modal"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Expense Title *
              </label>
              <input
                type="text"
                required
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Jaipur Hotel Booking, Dinner, Cab to Pushkar"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Amount ({trip.base_currency}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500"
              >
                {(Object.keys(EXPENSE_CATEGORIES) as ExpenseCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {EXPENSE_CATEGORIES[cat].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Expense Date
              </label>
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Paid By
              </label>
              <select
                value={paidById}
                onChange={(e) => setPaidById(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name} {m.status === "left" ? "(Left)" : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Upfront / Fixed Booking Toggle */}
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <div>
              <span className="block text-xs font-semibold text-slate-800">
                Upfront / Fixed Booking Cost
              </span>
              <span className="block text-[11px] text-slate-500">
                Mark pre-booked hotels, rentals, or tickets known in advance.
              </span>
            </div>
            <input
              type="checkbox"
              checked={isUpfrontFixed}
              onChange={(e) => setIsUpfrontFixed(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
          </label>

          {/* Split Type Toggle */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Split Type</span>
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setSplitType("equal")}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                    splitType === "equal"
                      ? "bg-white text-indigo-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Equal Split
                </button>
                <button
                  type="button"
                  onClick={() => setSplitType("exact")}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                    splitType === "exact"
                      ? "bg-white text-indigo-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Exact Amounts
                </button>
              </div>
            </div>

            {/* Participant Eligibility & Split List */}
            <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span>Participants ({selectedMemberIds.length} selected)</span>
                {splitType === "exact" && totalMinor > 0 && (
                  <span
                    className={`inline-flex items-center gap-1 font-semibold ${
                      exactValidation.valid ? "text-emerald-700" : "text-rose-600"
                    }`}
                  >
                    {exactValidation.valid ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Exact match
                      </>
                    ) : (
                      <>
                        Remaining:{" "}
                        {formatCurrency(exactValidation.diff, trip.base_currency)}
                      </>
                    )}
                  </span>
                )}
              </div>

              {eligibilityList.map(({ member, eligible, reason, badgeText }) => {
                const checked = selectedMemberIds.includes(member.id);
                const equalShare = equalPreviewMap.get(member.id);

                return (
                  <div
                    key={member.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 transition ${
                      checked
                        ? "border-indigo-200 bg-white"
                        : "border-slate-200/80 bg-slate-100/60 opacity-80"
                    }`}
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleParticipant(member.id)}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <AvatarBadge
                        name={member.display_name}
                        color={member.avatar_color}
                        size="xs"
                        dimmed={!eligible}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-medium text-slate-900">
                            {member.display_name}
                          </span>
                          {member.id === paidById && (
                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                              Payer
                            </span>
                          )}
                          {!eligible && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              <ShieldAlert className="h-3 w-3" />
                              {badgeText}
                            </span>
                          )}
                          {eligible && reason === "eligible" && (
                            <span className="text-[10px] text-emerald-700">
                              {badgeText === "Eligible" ? "" : badgeText}
                            </span>
                          )}
                        </div>
                      </div>
                    </label>

                    {checked && splitType === "equal" && (
                      <span className="text-xs font-semibold text-slate-700">
                        {equalShare !== undefined
                          ? formatCurrency(equalShare, trip.base_currency)
                          : "—"}
                      </span>
                    )}

                    {checked && splitType === "exact" && (
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={exactInputs[member.id] ?? ""}
                          onChange={(e) =>
                            setExactInputs((prev) => ({
                              ...prev,
                              [member.id]: e.target.value,
                            }))
                          }
                          placeholder={
                            totalMinor > 0 && selectedMemberIds.length > 0
                              ? fromMinorUnits(
                                  Math.floor(totalMinor / selectedMemberIds.length)
                                ).toFixed(2)
                              : "0.00"
                          }
                          className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-right text-xs font-semibold text-slate-900 outline-none focus:border-indigo-500"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {saving ? "Saving..." : "Save Expense"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
