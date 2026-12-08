import { NextRequest, NextResponse } from "next/server";
import { getTripByJoinCode, joinTrip } from "@/lib/db/store";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const bundle = await getTripByJoinCode(code);
    if (!bundle) {
      return NextResponse.json(
        { error: "No trip found with that join code." },
        { status: 404 }
      );
    }
    return NextResponse.json(bundle);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to lookup trip" },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const bundle = await getTripByJoinCode(code);
    if (!bundle) {
      return NextResponse.json(
        { error: "Invalid join code. Please verify and try again." },
        { status: 404 }
      );
    }

    const body = (await req.json()) as {
      user_id?: string;
      display_name?: string;
      avatar_color?: string;
      joined_at?: string;
    };

    if (!body.display_name?.trim()) {
      return NextResponse.json(
        { error: "Display name is required to join the trip." },
        { status: 400 }
      );
    }

    const result = await joinTrip({
      tripId: bundle.trip.id,
      userId: body.user_id || crypto.randomUUID(),
      displayName: body.display_name,
      avatarColor: body.avatar_color || "#059669",
      joinedAt: body.joined_at,
    });

    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to join trip" },
      { status: 500 }
    );
  }
}
