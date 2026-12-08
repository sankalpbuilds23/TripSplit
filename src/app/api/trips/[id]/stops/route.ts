import { NextRequest, NextResponse } from "next/server";
import {
  deleteRouteStop,
  insertRouteStop,
  reorderRouteStops,
  updateRouteStop,
} from "@/lib/db/store";
import type { TravelMode } from "@/types/tripsplit";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as {
      location_name?: string;
      after_stop_id?: string | null;
      arrival_datetime?: string | null;
      departure_datetime?: string | null;
      duration_notes?: string | null;
      notes?: string | null;
      travel_mode_to_next?: TravelMode | null;
    };
    if (!body.location_name?.trim()) {
      return NextResponse.json({ error: "Location name is required" }, { status: 400 });
    }
    const bundle = await insertRouteStop({
      tripId: id,
      location_name: body.location_name,
      after_stop_id: body.after_stop_id ?? null,
      arrival_datetime: body.arrival_datetime ?? null,
      departure_datetime: body.departure_datetime ?? null,
      duration_notes: body.duration_notes ?? null,
      notes: body.notes ?? null,
      travel_mode_to_next: body.travel_mode_to_next ?? "car_cab",
    });
    return NextResponse.json(bundle, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to add stop" },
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
      action?: "reorder" | "update";
      ordered_stop_ids?: string[];
      stop_id?: string;
      location_name?: string;
      arrival_datetime?: string | null;
      departure_datetime?: string | null;
      duration_notes?: string | null;
      notes?: string | null;
      travel_mode_to_next?: TravelMode | null;
      lat?: number | null;
      lng?: number | null;
    };

    if (body.action === "reorder" && Array.isArray(body.ordered_stop_ids)) {
      const bundle = await reorderRouteStops(id, body.ordered_stop_ids);
      return NextResponse.json(bundle);
    }

    if (!body.stop_id) {
      return NextResponse.json({ error: "stop_id is required" }, { status: 400 });
    }

    const bundle = await updateRouteStop({
      tripId: id,
      stopId: body.stop_id,
      location_name: body.location_name,
      arrival_datetime: body.arrival_datetime,
      departure_datetime: body.departure_datetime,
      duration_notes: body.duration_notes,
      notes: body.notes,
      travel_mode_to_next: body.travel_mode_to_next,
      lat: body.lat,
      lng: body.lng,
    });
    return NextResponse.json(bundle);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update stop" },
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
    const stopId = req.nextUrl.searchParams.get("stopId");
    if (!stopId) {
      return NextResponse.json({ error: "stopId query param is required" }, { status: 400 });
    }
    const bundle = await deleteRouteStop(id, stopId);
    return NextResponse.json(bundle);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to delete stop" },
      { status: 400 }
    );
  }
}
