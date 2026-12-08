import { NextRequest, NextResponse } from "next/server";
import { getTripBundle, updateTripStatus } from "@/lib/db/store";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const bundle = await getTripBundle(id);
    if (!bundle) {
      return NextResponse.json({ error: "Trip not found" }, { status: 404 });
    }
    return NextResponse.json(bundle);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to fetch trip" },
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
    const body = (await req.json()) as { status?: "active" | "closed" };
    if (body.status !== "active" && body.status !== "closed") {
      return NextResponse.json({ error: "Invalid trip status" }, { status: 400 });
    }
    const bundle = await updateTripStatus(id, body.status);
    return NextResponse.json(bundle);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update trip" },
      { status: 500 }
    );
  }
}
