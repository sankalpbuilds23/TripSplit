import { NextRequest, NextResponse } from "next/server";
import { launchOrGetDemoTrip, resetDemoTrip } from "@/lib/db/store";

export async function POST(req: NextRequest) {
  try {
    let action = "launch";
    try {
      const body = (await req.json()) as { action?: string };
      if (body?.action === "reset") action = "reset";
    } catch {
      // empty body defaults to launch
    }

    const bundle = action === "reset" ? await resetDemoTrip() : await launchOrGetDemoTrip();
    return NextResponse.json(bundle);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load demo trip" },
      { status: 500 }
    );
  }
}
