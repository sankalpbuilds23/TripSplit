import type {
  CategoryBreakdownItem,
  DailySpendItem,
  Expense,
  ExpenseCategory,
  MemberBalance,
  SettlementTransfer,
  Trip,
  TripAnalytics,
  TripMember,
} from "@/types/tripsplit";
import { CURRENCIES, EXPENSE_CATEGORIES } from "@/lib/constants";

/**
 * Normalize an ISO date or timestamp into a comparable YYYY-MM-DD key.
 */
export function toDateKey(input: string): string {
  if (!input) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    return input;
  }
  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) {
    return input.slice(0, 10);
  }
  return parsed.toISOString().slice(0, 10);
}

/**
 * Compute 1-based Day number relative to trip start_date.
 */
export function getTripDayNumber(tripStartDate: string, targetDate: string): number {
  const start = new Date(`${toDateKey(tripStartDate)}T00:00:00Z`);
  const target = new Date(`${toDateKey(targetDate)}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(target.getTime())) {
    return 1;
  }
  const diffDays = Math.round((target.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  return diffDays + 1;
}

/**
 * Convert major-unit decimal string/number (e.g. 123.45) to integer minor units (12345).
 */
export function toMinorUnits(majorAmount: number | string): number {
  const num = typeof majorAmount === "string" ? Number.parseFloat(majorAmount) : majorAmount;
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

/**
 * Convert integer minor units (e.g. 12345) to major units (123.45).
 */
export function fromMinorUnits(minorUnits: number): number {
  return minorUnits / 100;
}

/**
 * Format integer minor units into a localized currency string.
 */
export function formatCurrency(minorUnits: number, currencyCode = "INR"): string {
  const curr = CURRENCIES.find((c) => c.code === currencyCode);
  const symbol = curr?.symbol ?? `${currencyCode} `;
  const absMajor = Math.abs(minorUnits) / 100;
  const formatted = new Intl.NumberFormat(currencyCode === "INR" ? "en-IN" : "en-US", {
    minimumFractionDigits: absMajor % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(absMajor);
  return `${minorUnits < 0 ? "-" : ""}${symbol}${formatted}`;
}

/**
 * Deterministic member eligibility check for a given expense date.
 * Eligible iff joined_at <= expense_date AND (left_at IS NULL OR left_at >= expense_date).
 */
export interface MemberEligibilityResult {
  member: TripMember;
  eligible: boolean;
  reason: "eligible" | "joined_late" | "left_early";
  badgeText: string;
}

export function evaluateMemberEligibility(
  member: TripMember,
  expenseDate: string,
  tripStartDate: string
): MemberEligibilityResult {
  const expenseDay = toDateKey(expenseDate);
  const joinedDay = toDateKey(member.joined_at);
  const leftDay = member.left_at ? toDateKey(member.left_at) : null;

  if (joinedDay > expenseDay) {
    const dayNum = getTripDayNumber(tripStartDate, joinedDay);
    return {
      member,
      eligible: false,
      reason: "joined_late",
      badgeText: `Joined Day ${dayNum} — excluded by default`,
    };
  }

  if (leftDay && leftDay < expenseDay) {
    const dayNum = getTripDayNumber(tripStartDate, leftDay);
    return {
      member,
      eligible: false,
      reason: "left_early",
      badgeText: `Left Day ${dayNum} — excluded by default`,
    };
  }

  return {
    member,
    eligible: true,
    reason: "eligible",
    badgeText: member.status === "left" && leftDay === expenseDay ? "Left today (included)" : "Eligible",
  };
}

/**
 * Deterministic penny/paisa-exact equal split algorithm.
 * Distributes +1 minor unit to the first R participants so sum(splits) === totalMinorUnits.
 */
export function calculateEqualSplits(
  totalMinorUnits: number,
  memberIds: string[]
): { member_id: string; owed_amount: number }[] {
  if (!Number.isInteger(totalMinorUnits) || totalMinorUnits <= 0) {
    throw new Error("Total amount in minor units must be a positive integer.");
  }
  if (memberIds.length === 0) {
    throw new Error("At least one member must be selected for the split.");
  }

  const uniqueMemberIds = Array.from(new Set(memberIds));
  const count = uniqueMemberIds.length;
  const baseShare = Math.floor(totalMinorUnits / count);
  const remainder = totalMinorUnits % count;

  return uniqueMemberIds.map((memberId, index) => ({
    member_id: memberId,
    owed_amount: baseShare + (index < remainder ? 1 : 0),
  }));
}

/**
 * Validate exact splits down to the exact minor unit (paisa/cent).
 */
export function validateExactSplits(
  totalMinorUnits: number,
  splits: { member_id: string; owed_amount: number }[]
): { valid: boolean; sum: number; diff: number; error?: string } {
  if (!Number.isInteger(totalMinorUnits) || totalMinorUnits <= 0) {
    return {
      valid: false,
      sum: 0,
      diff: totalMinorUnits,
      error: "Expense amount must be greater than zero.",
    };
  }
  if (splits.length === 0) {
    return {
      valid: false,
      sum: 0,
      diff: totalMinorUnits,
      error: "Select at least one participant.",
    };
  }
  for (const s of splits) {
    if (!Number.isInteger(s.owed_amount) || s.owed_amount < 0) {
      return {
        valid: false,
        sum: 0,
        diff: totalMinorUnits,
        error: "Split amounts must be non-negative whole minor units.",
      };
    }
  }
  const sum = splits.reduce((acc, s) => acc + s.owed_amount, 0);
  const diff = totalMinorUnits - sum;
  if (diff !== 0) {
    return {
      valid: false,
      sum,
      diff,
      error: `Split sum differs from total by ${Math.abs(diff)} minor units.`,
    };
  }
  return { valid: true, sum, diff: 0 };
}

/**
 * Calculate live running balances per member.
 * Net Balance = Total Paid - Total Consumed.
 * Self-payments automatically cancel out: paying T with own share S gives net +(T - S).
 */
export function calculateMemberBalances(
  members: TripMember[],
  expenses: Expense[]
): MemberBalance[] {
  const paidMap = new Map<string, number>();
  const consumedMap = new Map<string, number>();

  for (const m of members) {
    paidMap.set(m.id, 0);
    consumedMap.set(m.id, 0);
  }

  for (const expense of expenses) {
    paidMap.set(
      expense.paid_by_member_id,
      (paidMap.get(expense.paid_by_member_id) ?? 0) + expense.amount
    );
    for (const split of expense.splits) {
      consumedMap.set(
        split.member_id,
        (consumedMap.get(split.member_id) ?? 0) + split.owed_amount
      );
    }
  }

  return members.map((member) => {
    const totalPaid = paidMap.get(member.id) ?? 0;
    const totalConsumed = consumedMap.get(member.id) ?? 0;
    return {
      memberId: member.id,
      displayName: member.display_name,
      avatarColor: member.avatar_color,
      role: member.role,
      status: member.status,
      totalPaid,
      totalConsumed,
      netBalance: totalPaid - totalConsumed,
    };
  });
}

/**
 * Greedy min-cash-flow / two-pointer debt simplification algorithm.
 * Eliminates circular debts (A->B->C->A) and minimizes payment count.
 */
export function simplifyDebts(balances: MemberBalance[]): SettlementTransfer[] {
  const creditors = balances
    .filter((b) => b.netBalance > 0)
    .map((b) => ({
      memberId: b.memberId,
      name: b.displayName,
      color: b.avatarColor,
      remaining: b.netBalance,
    }))
    .sort((a, b) => b.remaining - a.remaining || a.memberId.localeCompare(b.memberId));

  const debtors = balances
    .filter((b) => b.netBalance < 0)
    .map((b) => ({
      memberId: b.memberId,
      name: b.displayName,
      color: b.avatarColor,
      remaining: Math.abs(b.netBalance),
    }))
    .sort((a, b) => b.remaining - a.remaining || a.memberId.localeCompare(b.memberId));

  const transfers: SettlementTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const amount = Math.min(debtor.remaining, creditor.remaining);

    if (amount > 0) {
      transfers.push({
        fromMemberId: debtor.memberId,
        fromName: debtor.name,
        fromColor: debtor.color,
        toMemberId: creditor.memberId,
        toName: creditor.name,
        toColor: creditor.color,
        amount,
      });
    }

    debtor.remaining -= amount;
    creditor.remaining -= amount;

    if (debtor.remaining === 0) i++;
    if (creditor.remaining === 0) j++;
  }

  return transfers;
}

/**
 * Compute comprehensive end-of-trip analytics deterministically.
 */
export function computeTripAnalytics(
  trip: Trip,
  members: TripMember[],
  expenses: Expense[]
): TripAnalytics {
  const totalSpend = expenses.reduce((sum, e) => sum + e.amount, 0);
  const memberBalances = calculateMemberBalances(members, expenses);
  const settlements = simplifyDebts(memberBalances);

  const activeMemberCount = Math.max(
    members.filter((m) => m.status === "active").length,
    members.length,
    1
  );
  const averagePerMember = Math.round(totalSpend / activeMemberCount);

  // Category breakdown
  const catMap = new Map<ExpenseCategory, { amount: number; count: number }>();
  (Object.keys(EXPENSE_CATEGORIES) as ExpenseCategory[]).forEach((cat) => {
    catMap.set(cat, { amount: 0, count: 0 });
  });

  for (const expense of expenses) {
    const current = catMap.get(expense.category) ?? { amount: 0, count: 0 };
    catMap.set(expense.category, {
      amount: current.amount + expense.amount,
      count: current.count + 1,
    });
  }

  const categoryBreakdown: CategoryBreakdownItem[] = Array.from(catMap.entries())
    .map(([category, stats]) => ({
      category,
      label: EXPENSE_CATEGORIES[category].label,
      amount: stats.amount,
      percentage: totalSpend > 0 ? Math.round((stats.amount / totalSpend) * 1000) / 10 : 0,
      count: stats.count,
    }))
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  // Day-wise spending trend
  const dailyMap = new Map<string, { amount: number; count: number }>();
  for (const expense of expenses) {
    const key = toDateKey(expense.expense_date);
    const current = dailyMap.get(key) ?? { amount: 0, count: 0 };
    dailyMap.set(key, {
      amount: current.amount + expense.amount,
      count: current.count + 1,
    });
  }

  // Include trip date range days for a continuous chart when reasonable (<= 31 days)
  const start = new Date(`${toDateKey(trip.start_date)}T00:00:00Z`);
  const end = new Date(`${toDateKey(trip.end_date)}T00:00:00Z`);
  if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
    const spanDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    if (spanDays >= 1 && spanDays <= 31) {
      for (let d = 0; d < spanDays; d++) {
        const dt = new Date(start.getTime() + d * 86400000);
        const key = dt.toISOString().slice(0, 10);
        if (!dailyMap.has(key)) {
          dailyMap.set(key, { amount: 0, count: 0 });
        }
      }
    }
  }

  const dailyTrend: DailySpendItem[] = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, stats]) => ({
      date,
      dayLabel: `Day ${getTripDayNumber(trip.start_date, date)}`,
      amount: stats.amount,
      count: stats.count,
    }));

  const activeDays = Math.max(
    1,
    dailyTrend.filter((d) => d.count > 0).length || dailyTrend.length
  );

  return {
    totalSpend,
    averagePerMember,
    expenseCount: expenses.length,
    activeDays,
    memberBalances,
    settlements,
    categoryBreakdown,
    dailyTrend,
  };
}

/**
 * Format a clean WhatsApp/chat shareable settlement summary.
 */
export function formatSettlementSummaryText(
  trip: Trip,
  analytics: TripAnalytics
): string {
  const lines: string[] = [
    `✈️ *${trip.name}* — Final Settlement`,
    `📍 ${trip.origin} → ${trip.destination}`,
    `💰 Total Spend: ${formatCurrency(analytics.totalSpend, trip.base_currency)} (${analytics.expenseCount} expenses)`,
    "",
    "🔁 *Simplified Settlement Plan:*",
  ];

  if (analytics.settlements.length === 0) {
    lines.push("✅ Everyone is already settled up!");
  } else {
    analytics.settlements.forEach((t, idx) => {
      lines.push(
        `${idx + 1}. ${t.fromName} pays ${t.toName} ${formatCurrency(t.amount, trip.base_currency)}`
      );
    });
  }

  lines.push("", "Generated by TripSplit");
  return lines.join("\n");
}
