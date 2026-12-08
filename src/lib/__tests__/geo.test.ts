import { describe, expect, it } from "vitest";
import {
  estimateSegmentTravel,
  haversineDistanceKm,
  lookupKnownLocation,
} from "../geo";

describe("Geo & Route Estimation Helpers", () => {
  it("resolves known Indian trip cities immediately without external API calls", () => {
    expect(lookupKnownLocation("Delhi")).toEqual({ lat: 28.6139, lng: 77.209 });
    expect(lookupKnownLocation("jaipur, rajasthan")).toEqual({ lat: 26.9124, lng: 75.7873 });
    expect(lookupKnownLocation("Unknown Village XYZ")).toBeNull();
  });

  it("computes realistic Haversine distance and mode-based travel duration estimates", () => {
    const delhi = lookupKnownLocation("Delhi")!;
    const jaipur = lookupKnownLocation("Jaipur")!;
    const km = haversineDistanceKm(delhi, jaipur);
    expect(km).toBeGreaterThan(220);
    expect(km).toBeLessThan(270);

    const trainEst = estimateSegmentTravel(km, "train");
    const flightEst = estimateSegmentTravel(km, "flight");
    expect(trainEst.distanceLabel).toContain("km");
    expect(trainEst.durationLabel).toContain("h");
    expect(flightEst.durationLabel).toContain("m");
  });
});
