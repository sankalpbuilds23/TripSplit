import { describe, expect, it } from "vitest";
import {
  calculateEqualSplits,
  calculateMemberBalances,
  computeTripAnalytics,
  evaluateMemberEligibility,
  formatCurrency,
  simplifyDebts,
  toMinorUnits,
  validateExactSplits,
} from "../finance";
import type { Expense, Trip, TripMember } from "@/types/tripsplit";

const baseTrip: Trip = {
  id: "trip-1",
  name: "Rajasthan Trip",
  origin: "Delhi",
  destination: "Udaipur",
  start_date: "2026-12-01",
  end_date: "2026-12-06",
  base_currency: "INR",
  join_code: "RAJ123",
  status: "active",
  created_by: "u-aman",
  created_at: "2026-12-01T00:00:00Z",
};

const members: TripMember[] = [
  {
    id: "m-aman",
    trip_id: "trip-1",
    user_id: "u-aman",
    display_name: "Aman",
    avatar_color: "#4F46E5",
    role: "admin",
    joined_at: "2026-12-01T08:00:00Z",
    left_at: null,
    status: "active",
  },
  {
    id: "m-riya",
    trip_id: "trip-1",
    user_id: "u-riya",
    display_name: "Riya",
    avatar_color: "#059669",
    role: "member",
    joined_at: "2026-12-01T08:00:00Z",
    left_at: null,
    status: "active",
  },
  {
    id: "m-karan",
    trip_id: "trip-1",
    user_id: "u-karan",
    display_name: "Karan",
    avatar_color: "#D97706",
    role: "member",
    joined_at: "2026-12-01T08:00:00Z",
    left_at: null,
    status: "active",
  },
  {
    id: "m-neha",
    trip_id: "trip-1",
    user_id: "u-neha",
    display_name: "Neha",
    avatar_color: "#E11D48",
    role: "member",
    joined_at: "2026-12-04T09:00:00Z", // Day 4 late joiner
    left_at: null,
    status: "active",
  },
];

describe("Deterministic Finance Engine", () => {
  it("converts major currency to integer minor units accurately", () => {
    expect(toMinorUnits(100)).toBe(10000);
    expect(toMinorUnits("33.34")).toBe(3334);
    expect(toMinorUnits(19.99)).toBe(1999);
    expect(formatCurrency(900000, "INR")).toBe("₹9,000");
    expect(formatCurrency(3334, "INR")).toBe("₹33.34");
  });

  it("handles uneven equal splits with exact paisa/penny rounding (₹100 / 3 = ₹33.34 + ₹33.33 + ₹33.33)", () => {
    const splits = calculateEqualSplits(10000, ["m-aman", "m-riya", "m-karan"]);
    expect(splits).toEqual([
      { member_id: "m-aman", owed_amount: 3334 },
      { member_id: "m-riya", owed_amount: 3333 },
      { member_id: "m-karan", owed_amount: 3333 },
    ]);
    const total = splits.reduce((sum, s) => sum + s.owed_amount, 0);
    expect(total).toBe(10000);
  });

  it("validates exact splits strictly down to the last minor unit", () => {
    const bad = validateExactSplits(5000, [
      { member_id: "m-aman", owed_amount: 2500 },
      { member_id: "m-riya", owed_amount: 2499 },
    ]);
    expect(bad.valid).toBe(false);
    expect(bad.diff).toBe(1);

    const good = validateExactSplits(5000, [
      { member_id: "m-aman", owed_amount: 2500 },
      { member_id: "m-riya", owed_amount: 2500 },
    ]);
    expect(good.valid).toBe(true);
  });

  it("excludes late joiners from prior expenses and includes them from join day onward", () => {
    const neha = members[3];
    const day2Check = evaluateMemberEligibility(neha, "2026-12-02", baseTrip.start_date);
    expect(day2Check.eligible).toBe(false);
    expect(day2Check.reason).toBe("joined_late");
    expect(day2Check.badgeText).toContain("Joined Day 4");

    const day4Check = evaluateMemberEligibility(neha, "2026-12-04", baseTrip.start_date);
    expect(day4Check.eligible).toBe(true);
  });

  it("excludes early leavers from expenses dated after their exit", () => {
    const earlyLeaver: TripMember = {
      ...members[2],
      left_at: "2026-12-03T18:00:00Z", // Left Day 3
      status: "left",
    };
    expect(evaluateMemberEligibility(earlyLeaver, "2026-12-03", baseTrip.start_date).eligible).toBe(true);
    const day4Check = evaluateMemberEligibility(earlyLeaver, "2026-12-04", baseTrip.start_date);
    expect(day4Check.eligible).toBe(false);
    expect(day4Check.reason).toBe("left_early");
    expect(day4Check.badgeText).toContain("Left Day 3");
  });

  it("handles self-payment without owing oneself and simplifies Rajasthan Trip debts cleanly", () => {
    const expenses: Expense[] = [
      {
        id: "e1",
        trip_id: "trip-1",
        title: "Jaipur Hotel Booking",
        amount: 900000, // ₹9,000
        category: "stay",
        expense_date: "2026-12-01",
        paid_by_member_id: "m-aman",
        split_type: "equal",
        is_upfront_fixed: true,
        created_at: "2026-12-01T10:00:00Z",
        splits: calculateEqualSplits(900000, ["m-aman", "m-riya", "m-karan"]).map((s, i) => ({
          id: `s1-${i}`,
          expense_id: "e1",
          ...s,
        })),
      },
      {
        id: "e2",
        trip_id: "trip-1",
        title: "Jaipur Heritage Dinner",
        amount: 240000, // ₹2,400
        category: "food",
        expense_date: "2026-12-02",
        paid_by_member_id: "m-riya",
        split_type: "equal",
        is_upfront_fixed: false,
        created_at: "2026-12-02T21:00:00Z",
        splits: calculateEqualSplits(240000, ["m-aman", "m-riya", "m-karan"]).map((s, i) => ({
          id: `s2-${i}`,
          expense_id: "e2",
          ...s,
        })),
      },
      {
        id: "e3",
        trip_id: "trip-1",
        title: "Pushkar Scooter Rental",
        amount: 120000, // ₹1,200
        category: "transport",
        expense_date: "2026-12-04",
        paid_by_member_id: "m-karan",
        split_type: "equal",
        is_upfront_fixed: false,
        created_at: "2026-12-04T11:00:00Z",
        splits: calculateEqualSplits(120000, ["m-aman", "m-riya", "m-karan", "m-neha"]).map((s, i) => ({
          id: `s3-${i}`,
          expense_id: "e3",
          ...s,
        })),
      },
    ];

    const analytics = computeTripAnalytics(baseTrip, members, expenses);
    // Consumed:
    // Aman: 3000 + 800 + 300 = 4100; Paid: 9000 => +4900
    // Riya: 3000 + 800 + 300 = 4100; Paid: 2400 => -1700
    // Karan: 3000 + 800 + 300 = 4100; Paid: 1200 => -2900
    // Neha: 0 + 0 + 300 = 300; Paid: 0 => -300
    const byName = Object.fromEntries(analytics.memberBalances.map((b) => [b.displayName, b.netBalance]));
    expect(byName.Aman).toBe(490000);
    expect(byName.Riya).toBe(-170000);
    expect(byName.Karan).toBe(-290000);
    expect(byName.Neha).toBe(-30000);

    // Sum of all net balances MUST be 0
    const netSum = analytics.memberBalances.reduce((s, b) => s + b.netBalance, 0);
    expect(netSum).toBe(0);

    // Simplified transfers: Karan -> Aman 2900, Riya -> Aman 1700, Neha -> Aman 300 (3 transfers total!)
    expect(analytics.settlements.length).toBe(3);
    const totalSettled = analytics.settlements.reduce((s, t) => s + t.amount, 0);
    expect(totalSettled).toBe(490000);
  });

  it("eliminates circular debts (A -> B -> C -> A) cleanly", () => {
    const threeMembers = members.slice(0, 3);
    // A pays 100 for B, B pays 100 for C, C pays 50 for A => net: A=+50, B=0, C=-50
    const circularExpenses: Expense[] = [
      {
        id: "c1",
        trip_id: "trip-1",
        title: "A pays for B",
        amount: 10000,
        category: "food",
        expense_date: "2026-12-01",
        paid_by_member_id: "m-aman",
        split_type: "exact",
        is_upfront_fixed: false,
        created_at: "2026-12-01T10:00:00Z",
        splits: [{ id: "cs1", expense_id: "c1", member_id: "m-riya", owed_amount: 10000 }],
      },
      {
        id: "c2",
        trip_id: "trip-1",
        title: "B pays for C",
        amount: 10000,
        category: "food",
        expense_date: "2026-12-01",
        paid_by_member_id: "m-riya",
        split_type: "exact",
        is_upfront_fixed: false,
        created_at: "2026-12-01T11:00:00Z",
        splits: [{ id: "cs2", expense_id: "c2", member_id: "m-karan", owed_amount: 10000 }],
      },
      {
        id: "c3",
        trip_id: "trip-1",
        title: "C pays for A",
        amount: 5000,
        category: "food",
        expense_date: "2026-12-01",
        paid_by_member_id: "m-karan",
        split_type: "exact",
        is_upfront_fixed: false,
        created_at: "2026-12-01T12:00:00Z",
        splits: [{ id: "cs3", expense_id: "c3", member_id: "m-aman", owed_amount: 5000 }],
      },
    ];

    const balances = calculateMemberBalances(threeMembers, circularExpenses);
    const settlements = simplifyDebts(balances);

    expect(settlements).toEqual([
      {
        fromMemberId: "m-karan",
        fromName: "Karan",
        fromColor: "#D97706",
        toMemberId: "m-aman",
        toName: "Aman",
        toColor: "#4F46E5",
        amount: 5000,
      },
    ]);
  });
});
