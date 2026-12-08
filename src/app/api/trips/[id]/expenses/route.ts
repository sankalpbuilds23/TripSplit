import { NextRequest, NextResponse } from "next/server";
import { addExpense, deleteExpense } from "@/lib/db/store";
import type { ExpenseCategory, SplitType } from "@/types/tripsplit";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as {
      title?: string;
      amount?: number;
      category?: ExpenseCategory;
      expense_date?: string;
      paid_by_member_id?: string;
      split_type?: SplitType;
      is_upfront_fixed?: boolean;
      created_by_user_id?: string | null;
      participant_member_ids?: string[];
      exact_splits?: { member_id: string; owed_amount: number }[];
    };

    if (!body.title?.trim()) {
      return NextResponse.json({ error: "Expense title is required" }, { status: 400 });
    }
    if (!Number.isInteger(body.amount) || (body.amount ?? 0) <= 0) {
      return NextResponse.json(
        { error: "Amount must be a positive integer in minor units" },
        { status: 400 }
      );
    }
    if (!body.paid_by_member_id || !body.expense_date || !body.category || !body.split_type) {
      return NextResponse.json(
        { error: "Category, date, payer, and split type are required" },
        { status: 400 }
      );
    }

    const bundle = await addExpense({
      tripId: id,
      title: body.title,
      amount: body.amount!,
      category: body.category,
      expense_date: body.expense_date,
      paid_by_member_id: body.paid_by_member_id,
      split_type: body.split_type,
      is_upfront_fixed: Boolean(body.is_upfront_fixed),
      created_by_user_id: body.created_by_user_id ?? null,
      participant_member_ids: body.participant_member_ids,
      exact_splits: body.exact_splits,
    });

    return NextResponse.json(bundle, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to save expense" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const expenseId = req.nextUrl.searchParams.get("expenseId");
    if (!expenseId) {
      return NextResponse.json({ error: "expenseId query param is required" }, { status: 400 });
    }
    const bundle = await deleteExpense(id, expenseId);
    return NextResponse.json(bundle);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to delete expense" },
      { status: 400 }
    );
  }
}
