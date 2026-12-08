import { NextRequest, NextResponse } from "next/server";
import { createTrip } from "@/lib/db/store";
import type { TravelMode } from "@/types/tripsplit";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      name?: string;
      origin?: string;
      destination?: string;
      start_date?: string;
      end_date?: string;
      base_currency?: string;
      creator_user_id?: string;
      creator_name?: string;
      creator_color?: string;
      initial_travel_mode?: TravelMode;
    };

    if (!body.name?.trim() || !body.origin?.trim() || !body.destination?.trim()) {
      return NextResponse.json(
        { error: "Trip name, origin, and destination are required." },
        { status: 400 }
      );
    }
    if (!body.start_date || !body.end_date) {
      return NextResponse.json(
        { error: "Start date and end date are required." },
        { status: 400 }
      );
    }
    if (body.end_date < body.start_date) {
      return NextResponse.json(
        { error: "End date cannot be earlier than start date." },
        { status: 400 }
      );
    }

    const bundle = await createTrip({
      name: body.name,
      origin: body.origin,
      destination: body.destination,
      start_date: body.start_date,
      end_date: body.end_date,
      base_currency: body.base_currency || "INR",
      creator_user_id: body.creator_user_id || crypto.randomUUID(),
      creator_name: body.creator_name?.trim() || "Trip Admin",
      creator_color: body.creator_color || "#4F46E5",
      initial_travel_mode: body.initial_travel_mode || "train",
    });

    return NextResponse.json(bundle, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to create trip" },
      { status: 500 }
    );
  }
}
