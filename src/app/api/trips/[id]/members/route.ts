import { NextRequest, NextResponse } from "next/server";
import { joinTrip, removeTripMember, updateTripMember } from "@/lib/db/store";
import type { MemberRole, MemberStatus } from "@/types/tripsplit";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as {
      display_name?: string;
      avatar_color?: string;
      joined_at?: string;
      user_id?: string;
    };
    if (!body.display_name?.trim()) {
      return NextResponse.json({ error: "Member name is required" }, { status: 400 });
    }
    const result = await joinTrip({
      tripId: id,
      userId: body.user_id || crypto.randomUUID(),
      displayName: body.display_name,
      avatarColor: body.avatar_color || "#0284C7",
      joinedAt: body.joined_at,
    });
    return NextResponse.json(result.bundle, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to add member" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as {
      member_id?: string;
      role?: MemberRole;
      status?: MemberStatus;
      joined_at?: string;
      left_at?: string | null;
      display_name?: string;
    };
    if (!body.member_id) {
      return NextResponse.json({ error: "member_id is required" }, { status: 400 });
    }
    const bundle = await updateTripMember({
      tripId: id,
      memberId: body.member_id,
      role: body.role,
      status: body.status,
      joined_at: body.joined_at,
      left_at: body.left_at,
      display_name: body.display_name,
    });
    return NextResponse.json(bundle);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update member" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const memberId = req.nextUrl.searchParams.get("memberId");
    if (!memberId) {
      return NextResponse.json({ error: "memberId query param is required" }, { status: 400 });
    }
    const bundle = await removeTripMember(id, memberId);
    return NextResponse.json(bundle);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to remove member" },
      { status: 400 }
    );
  }
}
