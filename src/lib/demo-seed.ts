import crypto from "crypto";
import { calculateEqualSplits } from "@/lib/finance";
import type { Expense, RouteStop, Trip, TripMember } from "@/types/tripsplit";

export const DEMO_TRIP_ID = "00000000-0000-4000-8000-000000000101";
export const DEMO_JOIN_CODE = "RAJ626";

function addDays(baseIsoDate: string, days: number): string {
  const dt = new Date(`${baseIsoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function buildDemoTripData(options?: {
  tripId?: string;
  joinCode?: string;
  isDemo?: boolean;
}): {
  trip: Trip;
  members: TripMember[];
  stops: RouteStop[];
  expenses: Expense[];
} {
  const tripId = options?.tripId ?? DEMO_TRIP_ID;
  const joinCode = options?.joinCode ?? DEMO_JOIN_CODE;
  const isDemo = options?.isDemo ?? true;

  // Use a stable recent 6-day window anchored around today so dates look realistic
  const startDate = "2026-12-01";
  const endDate = addDays(startDate, 5); // 2026-12-06 (Day 1 to Day 6)

  const amanId = crypto.randomUUID();
  const riyaId = crypto.randomUUID();
  const karanId = crypto.randomUUID();
  const nehaId = crypto.randomUUID();

  const trip: Trip = {
    id: tripId,
    name: "Rajasthan Trip",
    origin: "Delhi",
    destination: "Udaipur",
    start_date: startDate,
    end_date: endDate,
    base_currency: "INR",
    join_code: joinCode,
    status: "active",
    is_demo: isDemo,
    created_by: "demo-aman",
    created_at: `${startDate}T07:00:00.000Z`,
  };

  const members: TripMember[] = [
    {
      id: amanId,
      trip_id: tripId,
      user_id: "demo-aman",
      display_name: "Aman",
      avatar_color: "#4F46E5",
      role: "admin",
      joined_at: `${startDate}T08:00:00.000Z`,
      left_at: null,
      status: "active",
    },
    {
      id: riyaId,
      trip_id: tripId,
      user_id: "demo-riya",
      display_name: "Riya",
      avatar_color: "#059669",
      role: "member",
      joined_at: `${startDate}T08:15:00.000Z`,
      left_at: null,
      status: "active",
    },
    {
      id: karanId,
      trip_id: tripId,
      user_id: "demo-karan",
      display_name: "Karan",
      avatar_color: "#D97706",
      role: "member",
      joined_at: `${startDate}T08:30:00.000Z`,
      left_at: null,
      status: "active",
    },
    {
      id: nehaId,
      trip_id: tripId,
      user_id: "demo-neha",
      display_name: "Neha",
      avatar_color: "#E11D48",
      role: "member",
      joined_at: `${addDays(startDate, 3)}T09:00:00.000Z`, // Day 4 late joiner
      left_at: null,
      status: "active",
    },
  ];

  const stops: RouteStop[] = [
    {
      id: crypto.randomUUID(),
      trip_id: tripId,
      location_name: "Delhi",
      stop_order: 0,
      arrival_datetime: `${startDate}T06:00:00.000Z`,
      departure_datetime: `${startDate}T07:30:00.000Z`,
      duration_notes: "Morning departure (Shatabdi Express)",
      notes: "Meet at New Delhi Railway Station Platform 1 by 7:00 AM.",
      travel_mode_to_next: "train",
      lat: 28.6139,
      lng: 77.209,
    },
    {
      id: crypto.randomUUID(),
      trip_id: tripId,
      location_name: "Jaipur",
      stop_order: 1,
      arrival_datetime: `${startDate}T12:15:00.000Z`,
      departure_datetime: `${addDays(startDate, 2)}T09:00:00.000Z`,
      duration_notes: "2 Nights — Pink City & Amer Fort",
      notes: "Hotel booked near MI Road. Dinner at Chokhi Dhani on Day 2.",
      travel_mode_to_next: "car_cab",
      lat: 26.9124,
      lng: 75.7873,
    },
    {
      id: crypto.randomUUID(),
      trip_id: tripId,
      location_name: "Ajmer",
      stop_order: 1.5,
      arrival_datetime: `${addDays(startDate, 2)}T11:30:00.000Z`,
      departure_datetime: `${addDays(startDate, 2)}T16:30:00.000Z`,
      duration_notes: "5 Hours (Inserted mid-trip stop)",
      notes: "Added on Day 3! Quick stop at Ana Sagar Lake & Dargah Sharif.",
      travel_mode_to_next: "car_cab",
      lat: 26.4499,
      lng: 74.6399,
    },
    {
      id: crypto.randomUUID(),
      trip_id: tripId,
      location_name: "Pushkar",
      stop_order: 2,
      arrival_datetime: `${addDays(startDate, 2)}T17:15:00.000Z`,
      departure_datetime: `${addDays(startDate, 4)}T08:00:00.000Z`,
      duration_notes: "2 Nights — Neha joins on Day 4",
      notes: "Rent scooters on Day 4 morning after Neha arrives.",
      travel_mode_to_next: "bus",
      lat: 26.4897,
      lng: 74.5511,
    },
    {
      id: crypto.randomUUID(),
      trip_id: tripId,
      location_name: "Udaipur",
      stop_order: 3,
      arrival_datetime: `${addDays(startDate, 4)}T14:30:00.000Z`,
      departure_datetime: `${endDate}T20:00:00.000Z`,
      duration_notes: "2 Nights — Lake Pichola & City Palace",
      notes: "Sunset boat ride and final trip settlement on Day 6.",
      travel_mode_to_next: null,
      lat: 24.5854,
      lng: 73.7125,
    },
  ];

  const exp1Id = crypto.randomUUID();
  const exp2Id = crypto.randomUUID();
  const exp3Id = crypto.randomUUID();

  const expenses: Expense[] = [
    {
      id: exp1Id,
      trip_id: tripId,
      title: "Jaipur Hotel Booking (Upfront)",
      amount: 900000, // ₹9,000.00
      category: "stay",
      expense_date: startDate,
      paid_by_member_id: amanId,
      split_type: "equal",
      is_upfront_fixed: true,
      created_by_user_id: "demo-aman",
      created_at: `${startDate}T10:00:00.000Z`,
      splits: calculateEqualSplits(900000, [amanId, riyaId, karanId]).map((s) => ({
        id: crypto.randomUUID(),
        expense_id: exp1Id,
        ...s,
      })),
    },
    {
      id: exp2Id,
      trip_id: tripId,
      title: "Day 2 Heritage Dinner in Jaipur",
      amount: 240000, // ₹2,400.00
      category: "food",
      expense_date: addDays(startDate, 1),
      paid_by_member_id: riyaId,
      split_type: "equal",
      is_upfront_fixed: false,
      created_by_user_id: "demo-riya",
      created_at: `${addDays(startDate, 1)}T21:15:00.000Z`,
      splits: calculateEqualSplits(240000, [amanId, riyaId, karanId]).map((s) => ({
        id: crypto.randomUUID(),
        expense_id: exp2Id,
        ...s,
      })),
    },
    {
      id: exp3Id,
      trip_id: tripId,
      title: "Pushkar Scooter Rental (All 4)",
      amount: 120000, // ₹1,200.00
      category: "transport",
      expense_date: addDays(startDate, 3), // Day 4
      paid_by_member_id: karanId,
      split_type: "equal",
      is_upfront_fixed: false,
      created_by_user_id: "demo-karan",
      created_at: `${addDays(startDate, 3)}T11:00:00.000Z`,
      splits: calculateEqualSplits(120000, [amanId, riyaId, karanId, nehaId]).map((s) => ({
        id: crypto.randomUUID(),
        expense_id: exp3Id,
        ...s,
      })),
    },
  ];

  return { trip, members, stops, expenses };
}
