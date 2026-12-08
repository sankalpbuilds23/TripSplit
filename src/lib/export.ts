import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { fromMinorUnits } from "@/lib/finance";
import type { Expense, Trip, TripMember } from "@/types/tripsplit";

function escapeCsv(val: string | number | boolean): string {
  const str = String(val);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportExpensesToCsv(
  trip: Trip,
  members: TripMember[],
  expenses: Expense[]
): void {
  const memberMap = new Map(members.map((m) => [m.id, m.display_name]));

  const headers = [
    "Date",
    "Title",
    "Category",
    `Amount (${trip.base_currency})`,
    "Paid By",
    "Split Type",
    "Upfront Fixed",
    "Participants & Shares",
  ];

  const rows = expenses.map((exp) => {
    const payerName = memberMap.get(exp.paid_by_member_id) ?? "Unknown";
    const splitSummary = exp.splits
      .map((s) => `${memberMap.get(s.member_id) ?? "Member"}: ${fromMinorUnits(s.owed_amount).toFixed(2)}`)
      .join(" | ");

    return [
      exp.expense_date,
      exp.title,
      EXPENSE_CATEGORIES[exp.category]?.label ?? exp.category,
      fromMinorUnits(exp.amount).toFixed(2),
      payerName,
      exp.split_type,
      exp.is_upfront_fixed ? "Yes" : "No",
      splitSummary,
    ]
      .map(escapeCsv)
      .join(",");
  });

  const csv = [headers.map(escapeCsv).join(","), ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${trip.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-expenses.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
