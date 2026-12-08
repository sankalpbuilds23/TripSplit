export type TripStatus = "active" | "closed";
export type MemberRole = "admin" | "member";
export type MemberStatus = "active" | "left";

export type TravelMode =
  | "car_cab"
  | "bus"
  | "train"
  | "flight"
  | "bike"
  | "walking";

export type ExpenseCategory =
  | "stay"
  | "food"
  | "transport"
  | "activities"
  | "shopping"
  | "other";

export type SplitType = "equal" | "exact";

export interface Trip {
  id: string;
  name: string;
  origin: string;
  destination: string;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  base_currency: string;
  join_code: string;
  status: TripStatus;
  is_demo?: boolean;
  created_by: string;
  created_at: string;
}

export interface TripMember {
  id: string;
  trip_id: string;
  user_id: string;
  display_name: string;
  avatar_color: string;
  role: MemberRole;
  joined_at: string; // ISO date or timestamp
  left_at: string | null;
  status: MemberStatus;
}

export interface RouteStop {
  id: string;
  trip_id: string;
  location_name: string;
  stop_order: number;
  arrival_datetime: string | null;
  departure_datetime: string | null;
  duration_notes: string | null;
  notes: string | null;
  travel_mode_to_next: TravelMode | null;
  lat?: number | null;
  lng?: number | null;
  created_at?: string;
}

export interface ExpenseSplit {
  id: string;
  expense_id: string;
  member_id: string;
  owed_amount: number; // integer minor units (paise/cents)
}

export interface Expense {
  id: string;
  trip_id: string;
  title: string;
  amount: number; // integer minor units (paise/cents)
  category: ExpenseCategory;
  expense_date: string; // YYYY-MM-DD
  paid_by_member_id: string;
  split_type: SplitType;
  is_upfront_fixed: boolean;
  created_by_user_id?: string | null;
  created_at: string;
  splits: ExpenseSplit[];
}

export interface TripBundle {
  trip: Trip;
  members: TripMember[];
  stops: RouteStop[];
  expenses: Expense[];
  storage_mode: "supabase" | "local";
  updated_at: string;
}

export interface MemberBalance {
  memberId: string;
  displayName: string;
  avatarColor: string;
  role: MemberRole;
  status: MemberStatus;
  totalPaid: number; // minor units
  totalConsumed: number; // minor units
  netBalance: number; // totalPaid - totalConsumed (positive = gets back, negative = owes)
}

export interface SettlementTransfer {
  fromMemberId: string;
  fromName: string;
  fromColor: string;
  toMemberId: string;
  toName: string;
  toColor: string;
  amount: number; // integer minor units > 0
}

export interface CategoryBreakdownItem {
  category: ExpenseCategory;
  label: string;
  amount: number;
  percentage: number;
  count: number;
}

export interface DailySpendItem {
  date: string;
  dayLabel: string;
  amount: number;
  count: number;
}

export interface TripAnalytics {
  totalSpend: number;
  averagePerMember: number;
  expenseCount: number;
  activeDays: number;
  memberBalances: MemberBalance[];
  settlements: SettlementTransfer[];
  categoryBreakdown: CategoryBreakdownItem[];
  dailyTrend: DailySpendItem[];
}

export interface LocalUserSession {
  userId: string;
  displayName: string;
  avatarColor: string;
  email?: string | null;
}

export interface StopSuggestion {
  location: string;
  source: "gemini" | "openai" | "curated";
  highlights: string[];
  localFood: string[];
  travelTips: string;
}
