import type { ExpenseCategory, TravelMode } from "@/types/tripsplit";

export const CURRENCIES = [
  { code: "INR", symbol: "₹", name: "Indian Rupee" },
  { code: "USD", symbol: "$", name: "US Dollar" },
  { code: "EUR", symbol: "€", name: "Euro" },
  { code: "GBP", symbol: "£", name: "British Pound" },
  { code: "AED", symbol: "د.إ", name: "UAE Dirham" },
  { code: "SGD", symbol: "S$", name: "Singapore Dollar" },
  { code: "THB", symbol: "฿", name: "Thai Baht" },
  { code: "JPY", symbol: "¥", name: "Japanese Yen" },
] as const;

export const AVATAR_COLORS = [
  "#4F46E5", // Indigo
  "#059669", // Emerald
  "#D97706", // Amber
  "#E11D48", // Rose
  "#0284C7", // Sky
  "#7C3AED", // Violet
  "#0D9488", // Teal
  "#DB2777", // Pink
];

export const TRAVEL_MODES: Record<
  TravelMode,
  {
    label: string;
    shortLabel: string;
    color: string;
    bgClass: string;
    textClass: string;
    borderClass: string;
    avgSpeedKmh: number;
  }
> = {
  train: {
    label: "Train",
    shortLabel: "Train",
    color: "#4F46E5",
    bgClass: "bg-indigo-50",
    textClass: "text-indigo-700",
    borderClass: "border-indigo-200",
    avgSpeedKmh: 65,
  },
  car_cab: {
    label: "Car / Cab",
    shortLabel: "Cab",
    color: "#D97706",
    bgClass: "bg-amber-50",
    textClass: "text-amber-700",
    borderClass: "border-amber-200",
    avgSpeedKmh: 55,
  },
  bus: {
    label: "Bus",
    shortLabel: "Bus",
    color: "#059669",
    bgClass: "bg-emerald-50",
    textClass: "text-emerald-700",
    borderClass: "border-emerald-200",
    avgSpeedKmh: 45,
  },
  flight: {
    label: "Flight",
    shortLabel: "Flight",
    color: "#0284C7",
    bgClass: "bg-sky-50",
    textClass: "text-sky-700",
    borderClass: "border-sky-200",
    avgSpeedKmh: 650,
  },
  bike: {
    label: "Bike / Two-Wheeler",
    shortLabel: "Bike",
    color: "#EA580C",
    bgClass: "bg-orange-50",
    textClass: "text-orange-700",
    borderClass: "border-orange-200",
    avgSpeedKmh: 40,
  },
  walking: {
    label: "Walking",
    shortLabel: "Walk",
    color: "#64748B",
    bgClass: "bg-slate-100",
    textClass: "text-slate-700",
    borderClass: "border-slate-200",
    avgSpeedKmh: 5,
  },
};

export const EXPENSE_CATEGORIES: Record<
  ExpenseCategory,
  {
    label: string;
    color: string;
    badgeClass: string;
  }
> = {
  stay: {
    label: "Stay & Hotels",
    color: "#4F46E5",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  food: {
    label: "Food & Dining",
    color: "#D97706",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
  },
  transport: {
    label: "Transport & Fuel",
    color: "#0284C7",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
  },
  activities: {
    label: "Activities & Tickets",
    color: "#059669",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  shopping: {
    label: "Shopping",
    color: "#EC4899",
    badgeClass: "bg-pink-50 text-pink-700 border-pink-200",
  },
  other: {
    label: "Other",
    color: "#64748B",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
};
