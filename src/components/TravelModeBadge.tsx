"use client";

import React from "react";
import { Bike, Bus, Car, Footprints, Plane, Train } from "lucide-react";
import { TRAVEL_MODES } from "@/lib/constants";
import type { TravelMode } from "@/types/tripsplit";

export function TravelModeIcon({
  mode,
  className = "h-3.5 w-3.5",
}: {
  mode: TravelMode;
  className?: string;
}) {
  switch (mode) {
    case "train":
      return <Train className={className} />;
    case "car_cab":
      return <Car className={className} />;
    case "bus":
      return <Bus className={className} />;
    case "flight":
      return <Plane className={className} />;
    case "bike":
      return <Bike className={className} />;
    case "walking":
      return <Footprints className={className} />;
  }
}

export function TravelModeBadge({ mode }: { mode: TravelMode }) {
  const cfg = TRAVEL_MODES[mode];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${cfg.bgClass} ${cfg.textClass} ${cfg.borderClass}`}
    >
      <TravelModeIcon mode={mode} className="h-3.5 w-3.5" />
      {cfg.label}
    </span>
  );
}
