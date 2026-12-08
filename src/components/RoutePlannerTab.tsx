"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import {
  ArrowDown,
  ArrowUp,
  Clock,
  GripVertical,
  MapPin,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Utensils,
  Compass,
  X,
  Check,
} from "lucide-react";
import { TravelModeIcon } from "@/components/TravelModeBadge";
import { TRAVEL_MODES } from "@/lib/constants";
import { estimateSegmentTravel, haversineDistanceKm, lookupKnownLocation } from "@/lib/geo";
import type { RouteStop, StopSuggestion, TravelMode } from "@/types/tripsplit";

const RouteMap = dynamic(() => import("@/components/RouteMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[360px] items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 text-sm text-slate-500">
      Loading interactive map...
    </div>
  ),
});

interface RoutePlannerTabProps {
  tripId: string;
  stops: RouteStop[];
  isClosed: boolean;
  onInsertStop: (payload: {
    location_name: string;
    after_stop_id: string | null;
    arrival_datetime?: string | null;
    departure_datetime?: string | null;
    duration_notes?: string | null;
    notes?: string | null;
    travel_mode_to_next?: TravelMode | null;
  }) => Promise<void>;
  onUpdateStop: (payload: {
    stop_id: string;
    location_name?: string;
    arrival_datetime?: string | null;
    departure_datetime?: string | null;
    duration_notes?: string | null;
    notes?: string | null;
    travel_mode_to_next?: TravelMode | null;
  }) => Promise<void>;
  onDeleteStop: (stopId: string) => Promise<void>;
  onReorderStops: (orderedStopIds: string[]) => Promise<void>;
}

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return "";
  return iso.slice(0, 16);
}

export function RoutePlannerTab({
  stops,
  isClosed,
  onInsertStop,
  onUpdateStop,
  onDeleteStop,
  onReorderStops,
}: RoutePlannerTabProps) {
  const [insertAfterId, setInsertAfterId] = useState<string | null | undefined>(undefined);
  const [newLocation, setNewLocation] = useState("");
  const [newDuration, setNewDuration] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [newMode, setNewMode] = useState<TravelMode>("car_cab");
  const [saving, setSaving] = useState(false);

  const [editingStopId, setEditingStopId] = useState<string | null>(null);
  const [editLocation, setEditLocation] = useState("");
  const [editArrival, setEditArrival] = useState("");
  const [editDeparture, setEditDeparture] = useState("");
  const [editDuration, setEditDuration] = useState("");
  const [editNotes, setEditNotes] = useState("");

  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [suggestions, setSuggestions] = useState<Record<string, StopSuggestion>>({});
  const [loadingSuggestionId, setLoadingSuggestionId] = useState<string | null>(null);

  const startEdit = (stop: RouteStop) => {
    setEditingStopId(stop.id);
    setEditLocation(stop.location_name);
    setEditArrival(toDatetimeLocalValue(stop.arrival_datetime));
    setEditDeparture(toDatetimeLocalValue(stop.departure_datetime));
    setEditDuration(stop.duration_notes ?? "");
    setEditNotes(stop.notes ?? "");
  };

  const handleSaveEdit = async (stopId: string) => {
    if (!editLocation.trim()) return;
    setSaving(true);
    try {
      await onUpdateStop({
        stop_id: stopId,
        location_name: editLocation.trim(),
        arrival_datetime: editArrival ? `${editArrival}:00.000Z` : null,
        departure_datetime: editDeparture ? `${editDeparture}:00.000Z` : null,
        duration_notes: editDuration.trim() || null,
        notes: editNotes.trim() || null,
      });
      setEditingStopId(null);
    } finally {
      setSaving(false);
    }
  };

  const handleInsertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLocation.trim() || insertAfterId === undefined) return;
    setSaving(true);
    try {
      await onInsertStop({
        location_name: newLocation.trim(),
        after_stop_id: insertAfterId,
        duration_notes: newDuration.trim() || null,
        notes: newNotes.trim() || null,
        travel_mode_to_next: newMode,
      });
      setInsertAfterId(undefined);
      setNewLocation("");
      setNewDuration("");
      setNewNotes("");
    } finally {
      setSaving(false);
    }
  };

  const moveStop = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= stops.length) return;
    const copy = [...stops];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    await onReorderStops(copy.map((s) => s.id));
  };

  const handleDrop = async (dropIndex: number) => {
    if (dragIndex === null || dragIndex === dropIndex) {
      setDragIndex(null);
      return;
    }
    const copy = [...stops];
    const [moved] = copy.splice(dragIndex, 1);
    copy.splice(dropIndex, 0, moved);
    setDragIndex(null);
    await onReorderStops(copy.map((s) => s.id));
  };

  const fetchSuggestions = async (stop: RouteStop) => {
    setLoadingSuggestionId(stop.id);
    try {
      const res = await fetch("/api/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          location: stop.location_name,
          duration: stop.duration_notes ?? undefined,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as StopSuggestion;
        setSuggestions((prev) => ({ ...prev, [stop.id]: data }));
      }
    } finally {
      setLoadingSuggestionId(null);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Multi-Stop Timeline */}
      <div className="space-y-4 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Multi-Stop Route Timeline
            </h2>
            <p className="text-xs text-slate-500">
              Drag stops or use arrows to reorder. Insert stops or switch travel modes between any two stops.
            </p>
          </div>
          {!isClosed && (
            <button
              type="button"
              onClick={() =>
                setInsertAfterId(stops.length > 0 ? stops[stops.length - 1].id : null)
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Destination Stop
            </button>
          )}
        </div>

        {/* Insert Stop Inline Form */}
        {insertAfterId !== undefined && (
          <form
            onSubmit={handleInsertSubmit}
            className="rounded-2xl border-2 border-indigo-200 bg-indigo-50/40 p-4 shadow-xs"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-indigo-950">
                {insertAfterId
                  ? `Insert Stop After "${
                      stops.find((s) => s.id === insertAfterId)?.location_name ?? ""
                    }"`
                  : "Add Stop"}
              </h3>
              <button
                type="button"
                onClick={() => setInsertAfterId(undefined)}
                className="rounded-lg p-1 text-slate-500 hover:bg-white hover:text-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Location Name *
                </label>
                <input
                  type="text"
                  required
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  placeholder="e.g. Ajmer"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Duration / Stay Notes
                </label>
                <input
                  type="text"
                  value={newDuration}
                  onChange={(e) => setNewDuration(e.target.value)}
                  placeholder="e.g. 5 hours / 1 Night"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Travel Mode to Next Stop
                </label>
                <select
                  value={newMode}
                  onChange={(e) => setNewMode(e.target.value as TravelMode)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500"
                >
                  {(Object.keys(TRAVEL_MODES) as TravelMode[]).map((mode) => (
                    <option key={mode} value={mode}>
                      {TRAVEL_MODES[mode].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Collaborative Notes
                </label>
                <input
                  type="text"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Meetup point, landmarks, etc."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                />
              </div>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setInsertAfterId(undefined)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {saving ? "Saving..." : "Insert Stop"}
              </button>
            </div>
          </form>
        )}

        {/* Stops + Connectors */}
        <div className="space-y-1">
          {stops.map((stop, idx) => {
            const isOrigin = idx === 0;
            const isDest = idx === stops.length - 1;
            const nextStop = stops[idx + 1];
            const isEditing = editingStopId === stop.id;
            const suggestion = suggestions[stop.id];

            // Compute distance estimate to next stop if coords available
            let segmentEstimate: { distanceLabel: string; durationLabel: string } | null = null;
            if (nextStop) {
              const p1 =
                typeof stop.lat === "number" && typeof stop.lng === "number"
                  ? { lat: stop.lat, lng: stop.lng }
                  : lookupKnownLocation(stop.location_name);
              const p2 =
                typeof nextStop.lat === "number" && typeof nextStop.lng === "number"
                  ? { lat: nextStop.lat, lng: nextStop.lng }
                  : lookupKnownLocation(nextStop.location_name);
              if (p1 && p2) {
                const km = haversineDistanceKm(p1, p2);
                segmentEstimate = estimateSegmentTravel(km, stop.travel_mode_to_next);
              }
            }

            return (
              <React.Fragment key={stop.id}>
                {/* Stop Card */}
                <div
                  draggable={!isClosed && !isEditing}
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDrop(idx)}
                  className={`rounded-2xl border bg-white p-4 shadow-xs transition ${
                    dragIndex === idx
                      ? "border-indigo-400 opacity-60 ring-2 ring-indigo-100"
                      : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-600">
                            Location Name
                          </label>
                          <input
                            type="text"
                            value={editLocation}
                            onChange={(e) => setEditLocation(e.target.value)}
                            className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-indigo-500"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-600">
                            Duration of Stay
                          </label>
                          <input
                            type="text"
                            value={editDuration}
                            onChange={(e) => setEditDuration(e.target.value)}
                            placeholder="e.g. 2 Nights"
                            className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-indigo-500"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-600">
                            Planned Arrival
                          </label>
                          <input
                            type="datetime-local"
                            value={editArrival}
                            onChange={(e) => setEditArrival(e.target.value)}
                            className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-indigo-500"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-600">
                            Planned Departure
                          </label>
                          <input
                            type="datetime-local"
                            value={editDeparture}
                            onChange={(e) => setEditDeparture(e.target.value)}
                            className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-indigo-500"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600">
                          Collaborative Notes
                        </label>
                        <textarea
                          rows={2}
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-indigo-500"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingStopId(null)}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleSaveEdit(stop.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div className="flex flex-col items-center pt-0.5">
                          <span
                            className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-white shadow-xs ${
                              isOrigin
                                ? "bg-indigo-600"
                                : isDest
                                  ? "bg-emerald-600"
                                  : "bg-amber-500"
                            }`}
                          >
                            {idx + 1}
                          </span>
                          {!isClosed && (
                            <GripVertical className="mt-1.5 hidden h-4 w-4 cursor-grab text-slate-300 sm:block" />
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-bold text-slate-900">
                              {stop.location_name}
                            </h3>
                            {isOrigin && (
                              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                                Origin
                              </span>
                            )}
                            {isDest && (
                              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                Destination
                              </span>
                            )}
                            {!isOrigin && !isDest && (
                              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                                Stop
                              </span>
                            )}
                          </div>

                          {stop.duration_notes && (
                            <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-slate-600">
                              <Clock className="h-3.5 w-3.5 text-slate-400" />
                              {stop.duration_notes}
                            </p>
                          )}

                          {(stop.arrival_datetime || stop.departure_datetime) && (
                            <p className="mt-1 text-[11px] text-slate-500">
                              {stop.arrival_datetime
                                ? `Arrive: ${new Date(stop.arrival_datetime).toLocaleString([], {
                                    month: "short",
                                    day: "numeric",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}`
                                : ""}
                              {stop.arrival_datetime && stop.departure_datetime ? " · " : ""}
                              {stop.departure_datetime
                                ? `Depart: ${new Date(stop.departure_datetime).toLocaleString([], {
                                    month: "short",
                                    day: "numeric",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}`
                                : ""}
                            </p>
                          )}

                          {stop.notes && (
                            <p className="mt-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600">
                              {stop.notes}
                            </p>
                          )}

                          <div className="mt-2.5 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => fetchSuggestions(stop)}
                              disabled={loadingSuggestionId === stop.id}
                              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-100"
                            >
                              <Sparkles className="h-3 w-3" />
                              {loadingSuggestionId === stop.id
                                ? "Finding highlights..."
                                : suggestion
                                  ? "Refresh Highlights & Food"
                                  : "Suggest Local Highlights & Food"}
                            </button>
                          </div>

                          {/* Local Suggestions Drawer */}
                          {suggestion && (
                            <div className="mt-3 rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50/60 to-slate-50 p-3 text-xs">
                              <div className="mb-2 flex items-center justify-between">
                                <span className="font-semibold text-indigo-900">
                                  Local Guide: {suggestion.location}
                                </span>
                                <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                                  {suggestion.source === "curated"
                                    ? "Curated Local Tips"
                                    : `${suggestion.source.toUpperCase()} AI`}
                                </span>
                              </div>
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                <div>
                                  <p className="mb-1 flex items-center gap-1 font-semibold text-slate-700">
                                    <Compass className="h-3 w-3 text-indigo-600" />
                                    Highlights
                                  </p>
                                  <ul className="list-inside list-disc space-y-0.5 text-slate-600">
                                    {suggestion.highlights.map((h, i) => (
                                      <li key={i}>{h}</li>
                                    ))}
                                  </ul>
                                </div>
                                <div>
                                  <p className="mb-1 flex items-center gap-1 font-semibold text-slate-700">
                                    <Utensils className="h-3 w-3 text-amber-600" />
                                    Local Food
                                  </p>
                                  <ul className="list-inside list-disc space-y-0.5 text-slate-600">
                                    {suggestion.localFood.map((f, i) => (
                                      <li key={i}>{f}</li>
                                    ))}
                                  </ul>
                                </div>
                              </div>
                              {suggestion.travelTips && (
                                <p className="mt-2 border-t border-indigo-100 pt-1.5 text-[11px] text-slate-600">
                                  💡 {suggestion.travelTips}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {!isClosed && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveStop(idx, -1)}
                            disabled={idx === 0}
                            title="Move up"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveStop(idx, 1)}
                            disabled={idx === stops.length - 1}
                            title="Move down"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(stop)}
                            title="Edit stop"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {stops.length > 2 && (
                            <button
                              type="button"
                              onClick={() => onDeleteStop(stop.id)}
                              title="Delete stop"
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Segment Connector & Travel Mode Selector between S_i and S_{i+1} */}
                {nextStop && (
                  <div className="relative flex flex-wrap items-center justify-between gap-2 py-2 pl-6 pr-2">
                    <div className="absolute bottom-0 left-[29px] top-0 w-0.5 bg-slate-200" />
                    <div className="relative z-10 flex flex-wrap items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 shadow-2xs">
                      <span className="text-[11px] font-medium text-slate-500">
                        To {nextStop.location_name}:
                      </span>
                      <div className="inline-flex items-center gap-1.5">
                        <TravelModeIcon
                          mode={stop.travel_mode_to_next ?? "car_cab"}
                          className="h-3.5 w-3.5 text-amber-600"
                        />
                        <select
                          aria-label={`Travel mode from ${stop.location_name} to ${nextStop.location_name}`}
                          disabled={isClosed}
                          value={stop.travel_mode_to_next ?? "car_cab"}
                          onChange={(e) =>
                            onUpdateStop({
                              stop_id: stop.id,
                              travel_mode_to_next: e.target.value as TravelMode,
                            })
                          }
                          className="rounded-md bg-transparent text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-200 disabled:opacity-60"
                        >
                          {(Object.keys(TRAVEL_MODES) as TravelMode[]).map((mode) => (
                            <option key={mode} value={mode}>
                              {TRAVEL_MODES[mode].label}
                            </option>
                          ))}
                        </select>
                      </div>
                      {segmentEstimate && (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                          {segmentEstimate.distanceLabel} · {segmentEstimate.durationLabel}
                        </span>
                      )}
                    </div>

                    {!isClosed && (
                      <button
                        type="button"
                        onClick={() => setInsertAfterId(stop.id)}
                        className="relative z-10 inline-flex items-center gap-1 rounded-full border border-dashed border-indigo-300 bg-indigo-50/60 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-100"
                      >
                        <MapPin className="h-3 w-3" />+ Insert Stop Here
                      </button>
                    )}
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Right: Interactive OpenStreetMap */}
      <div className="lg:col-span-5">
        <div className="lg:sticky lg:top-6">
          <RouteMap stops={stops} />
        </div>
      </div>
    </div>
  );
}
