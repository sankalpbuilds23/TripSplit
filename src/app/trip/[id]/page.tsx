import React from "react";
import { TripWorkspace } from "@/components/TripWorkspace";
import { getTripBundle } from "@/lib/db/store";

export const dynamic = "force-dynamic";

export default async function TripPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const bundle = await getTripBundle(id);

  return <TripWorkspace tripId={id} initialBundle={bundle} />;
}
