import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { buildDemoTripData, DEMO_JOIN_CODE, DEMO_TRIP_ID } from "@/lib/demo-seed";
import { emitTripUpdate } from "@/lib/db/events";
import { calculateEqualSplits, validateExactSplits } from "@/lib/finance";
import { lookupKnownLocation } from "@/lib/geo";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type {
  Expense,
  ExpenseCategory,
  MemberRole,
  MemberStatus,
  RouteStop,
  SplitType,
  TravelMode,
  Trip,
  TripBundle,
  TripMember,
} from "@/types/tripsplit";

interface LocalDatabase {
  trips: Record<string, Trip>;
  members: Record<string, TripMember>;
  stops: Record<string, RouteStop>;
  expenses: Record<string, Omit<Expense, "splits">>;
  splits: Record<string, { id: string; expense_id: string; member_id: string; owed_amount: number }>;
}

declare global {
  var __tripsplitMutex: Promise<void> | undefined;
  var __tripsplitMemoryDb: LocalDatabase | undefined;
}

function getLocalDbPath(): string {
  const custom = process.env.TRIPSPLIT_LOCAL_DB_PATH;
  if (custom) return custom;
  return path.join(process.cwd(), ".data", "tripsplit-store.json");
}

function runWithLock<T>(fn: () => Promise<T>): Promise<T> {
  const current = globalThis.__tripsplitMutex ?? Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  globalThis.__tripsplitMutex = current.then(() => next);
  return current.then(async () => {
    try {
      return await fn();
    } finally {
      release();
    }
  });
}

function createInitialLocalDb(): LocalDatabase {
  const db: LocalDatabase = {
    trips: {},
    members: {},
    stops: {},
    expenses: {},
    splits: {},
  };
  const demo = buildDemoTripData();
  db.trips[demo.trip.id] = demo.trip;
  for (const m of demo.members) db.members[m.id] = m;
  for (const s of demo.stops) db.stops[s.id] = s;
  for (const e of demo.expenses) {
    const { splits, ...rest } = e;
    db.expenses[e.id] = rest;
    for (const sp of splits) db.splits[sp.id] = sp;
  }
  return db;
}

async function readLocalDb(): Promise<LocalDatabase> {
  if (globalThis.__tripsplitMemoryDb) {
    return globalThis.__tripsplitMemoryDb;
  }
  const primaryPath = getLocalDbPath();
  const fallbackPath = "/tmp/tripsplit-store.json";

  for (const filePath of [primaryPath, fallbackPath]) {
    try {
      const raw = await fs.readFile(/*turbopackIgnore: true*/ filePath, "utf8");
      const parsed = JSON.parse(raw) as LocalDatabase;
      globalThis.__tripsplitMemoryDb = parsed;
      return parsed;
    } catch {
      // try next path or seed
    }
  }

  const seeded = createInitialLocalDb();
  globalThis.__tripsplitMemoryDb = seeded;
  await writeLocalDb(seeded);
  return seeded;
}

async function writeLocalDb(db: LocalDatabase): Promise<void> {
  globalThis.__tripsplitMemoryDb = db;
  const primaryPath = getLocalDbPath();
  const payload = JSON.stringify(db, null, 2);

  try {
    await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(primaryPath), { recursive: true });
    await fs.writeFile(/*turbopackIgnore: true*/ primaryPath, payload, "utf8");
  } catch {
    try {
      await fs.writeFile(/*turbopackIgnore: true*/ "/tmp/tripsplit-store.json", payload, "utf8");
    } catch {
      // keep in memory if filesystem is completely read-only
    }
  }
}

function generateJoinCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return code;
}

function assembleLocalBundle(db: LocalDatabase, tripId: string): TripBundle | null {
  const trip = db.trips[tripId];
  if (!trip) return null;

  const members = Object.values(db.members)
    .filter((m) => m.trip_id === tripId)
    .sort((a, b) => a.joined_at.localeCompare(b.joined_at) || a.display_name.localeCompare(b.display_name));

  const stops = Object.values(db.stops)
    .filter((s) => s.trip_id === tripId)
    .sort((a, b) => a.stop_order - b.stop_order);

  const splitsByExpense = new Map<string, Expense["splits"]>();
  for (const sp of Object.values(db.splits)) {
    const arr = splitsByExpense.get(sp.expense_id) ?? [];
    arr.push(sp);
    splitsByExpense.set(sp.expense_id, arr);
  }

  const expenses: Expense[] = Object.values(db.expenses)
    .filter((e) => e.trip_id === tripId)
    .sort((a, b) => b.expense_date.localeCompare(a.expense_date) || b.created_at.localeCompare(a.created_at))
    .map((e) => ({
      ...e,
      splits: splitsByExpense.get(e.id) ?? [],
    }));

  return {
    trip,
    members,
    stops,
    expenses,
    storage_mode: "local",
    updated_at: new Date().toISOString(),
  };
}

// ============================================================================
// PUBLIC REPOSITORY API
// ============================================================================

export async function getTripBundle(tripId: string): Promise<TripBundle | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient()!;
    const [tripRes, membersRes, stopsRes, expensesRes] = await Promise.all([
      supabase.from("trips").select("*").eq("id", tripId).maybeSingle(),
      supabase
        .from("trip_members")
        .select("*")
        .eq("trip_id", tripId)
        .order("joined_at", { ascending: true }),
      supabase
        .from("route_stops")
        .select("*")
        .eq("trip_id", tripId)
        .order("stop_order", { ascending: true }),
      supabase
        .from("expenses")
        .select("*, splits:expense_splits(*)")
        .eq("trip_id", tripId)
        .order("expense_date", { ascending: false })
        .order("created_at", { ascending: false }),
    ]);

    if (tripRes.error) {
      throw new Error(`Supabase trips query failed: ${tripRes.error.message}`);
    }
    if (membersRes.error) {
      throw new Error(`Supabase trip_members query failed: ${membersRes.error.message}`);
    }
    if (stopsRes.error) {
      throw new Error(`Supabase route_stops query failed: ${stopsRes.error.message}`);
    }
    if (expensesRes.error) {
      throw new Error(`Supabase expenses query failed: ${expensesRes.error.message}`);
    }

    const trip = tripRes.data;
    if (!trip) return null;

    return {
      trip: trip as Trip,
      members: (membersRes.data ?? []) as TripMember[],
      stops: (stopsRes.data ?? []) as RouteStop[],
      expenses: ((expensesRes.data ?? []) as Expense[]).map((e) => ({
        ...e,
        amount: Number(e.amount),
        splits: (e.splits ?? []).map((s) => ({
          ...s,
          owed_amount: Number(s.owed_amount),
        })),
      })),
      storage_mode: "supabase",
      updated_at: new Date().toISOString(),
    };
  }

  return runWithLock(async () => {
    const db = await readLocalDb();
    return assembleLocalBundle(db, tripId);
  });
}

export async function getTripByJoinCode(joinCode: string): Promise<TripBundle | null> {
  const normalized = joinCode.trim().toUpperCase();
  if (!normalized) return null;

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient()!;
    const { data: trip } = await supabase
      .from("trips")
      .select("id")
      .eq("join_code", normalized)
      .maybeSingle();
    if (!trip) return null;
    return getTripBundle(trip.id);
  }

  return runWithLock(async () => {
    const db = await readLocalDb();
    const trip = Object.values(db.trips).find(
      (t) => t.join_code.toUpperCase() === normalized
    );
    if (!trip) return null;
    return assembleLocalBundle(db, trip.id);
  });
}

export async function launchOrGetDemoTrip(): Promise<TripBundle> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient()!;
    const { data: existing } = await supabase
      .from("trips")
      .select("id")
      .eq("join_code", DEMO_JOIN_CODE)
      .maybeSingle();

    if (existing) {
      const bundle = await getTripBundle(existing.id);
      if (bundle) return bundle;
    }
    return resetDemoTrip();
  }

  return runWithLock(async () => {
    const db = await readLocalDb();
    const existing = db.trips[DEMO_TRIP_ID];
    if (existing) {
      return assembleLocalBundle(db, DEMO_TRIP_ID)!;
    }
    const demo = buildDemoTripData();
    db.trips[demo.trip.id] = demo.trip;
    for (const m of demo.members) db.members[m.id] = m;
    for (const s of demo.stops) db.stops[s.id] = s;
    for (const e of demo.expenses) {
      const { splits, ...rest } = e;
      db.expenses[e.id] = rest;
      for (const sp of splits) db.splits[sp.id] = sp;
    }
    await writeLocalDb(db);
    return assembleLocalBundle(db, DEMO_TRIP_ID)!;
  });
}

export async function resetDemoTrip(): Promise<TripBundle> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient()!;
    const { data: existingRows } = await supabase
      .from("trips")
      .select("id")
      .or(`id.eq.${DEMO_TRIP_ID},join_code.eq.${DEMO_JOIN_CODE}`);

    if (existingRows && existingRows.length > 0) {
      for (const row of existingRows) {
        // Delete expenses first because expenses/expense_splits reference trip_members with ON DELETE RESTRICT
        const { error: expDelErr } = await supabase
          .from("expenses")
          .delete()
          .eq("trip_id", row.id);
        if (expDelErr) {
          throw new Error(`Failed to clear demo expenses: ${expDelErr.message}`);
        }
        const { error: tripDelErr } = await supabase
          .from("trips")
          .delete()
          .eq("id", row.id);
        if (tripDelErr) {
          throw new Error(`Failed to clear demo trip: ${tripDelErr.message}`);
        }
      }
    }

    const demo = buildDemoTripData();
    const { error: tripInsertErr } = await supabase.from("trips").insert(demo.trip);
    if (tripInsertErr) {
      throw new Error(`Failed to insert demo trip: ${tripInsertErr.message}`);
    }
    const { error: membersInsertErr } = await supabase.from("trip_members").insert(demo.members);
    if (membersInsertErr) {
      throw new Error(`Failed to insert demo members: ${membersInsertErr.message}`);
    }
    const { error: stopsInsertErr } = await supabase.from("route_stops").insert(demo.stops);
    if (stopsInsertErr) {
      throw new Error(`Failed to insert demo stops: ${stopsInsertErr.message}`);
    }
    for (const exp of demo.expenses) {
      const { splits, ...rest } = exp;
      const { error: expErr } = await supabase.from("expenses").insert(rest);
      if (expErr) {
        throw new Error(`Failed to insert demo expense: ${expErr.message}`);
      }
      const { error: splitErr } = await supabase.from("expense_splits").insert(splits);
      if (splitErr) {
        throw new Error(`Failed to insert demo expense splits: ${splitErr.message}`);
      }
    }
    const bundle = await getTripBundle(demo.trip.id);
    if (!bundle) {
      throw new Error(
        "Demo trip inserted, but could not be read back. Verify RLS policies and SUPABASE_SERVICE_ROLE_KEY."
      );
    }
    return bundle;
  }

  return runWithLock(async () => {
    const db = await readLocalDb();
    // Delete previous demo trip rows
    for (const [id, m] of Object.entries(db.members)) {
      if (m.trip_id === DEMO_TRIP_ID) delete db.members[id];
    }
    for (const [id, s] of Object.entries(db.stops)) {
      if (s.trip_id === DEMO_TRIP_ID) delete db.stops[id];
    }
    const deletedExpIds = new Set<string>();
    for (const [id, e] of Object.entries(db.expenses)) {
      if (e.trip_id === DEMO_TRIP_ID) {
        deletedExpIds.add(id);
        delete db.expenses[id];
      }
    }
    for (const [id, sp] of Object.entries(db.splits)) {
      if (deletedExpIds.has(sp.expense_id)) delete db.splits[id];
    }

    const demo = buildDemoTripData();
    db.trips[demo.trip.id] = demo.trip;
    for (const m of demo.members) db.members[m.id] = m;
    for (const s of demo.stops) db.stops[s.id] = s;
    for (const e of demo.expenses) {
      const { splits, ...rest } = e;
      db.expenses[e.id] = rest;
      for (const sp of splits) db.splits[sp.id] = sp;
    }
    await writeLocalDb(db);
    emitTripUpdate(DEMO_TRIP_ID, "demo_reset");
    return assembleLocalBundle(db, DEMO_TRIP_ID)!;
  });
}

export async function createTrip(input: {
  name: string;
  origin: string;
  destination: string;
  start_date: string;
  end_date: string;
  base_currency: string;
  creator_user_id: string;
  creator_name: string;
  creator_color: string;
  initial_travel_mode?: TravelMode;
}): Promise<TripBundle> {
  const joinCode = generateJoinCode();
  const mode = input.initial_travel_mode ?? "train";

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient()!;
    const { data: tripId, error } = await supabase.rpc("create_trip_atomic", {
      p_name: input.name.trim(),
      p_origin: input.origin.trim(),
      p_destination: input.destination.trim(),
      p_start_date: input.start_date,
      p_end_date: input.end_date,
      p_base_currency: input.base_currency,
      p_join_code: joinCode,
      p_creator_user_id: input.creator_user_id,
      p_creator_name: input.creator_name.trim(),
      p_creator_color: input.creator_color,
      p_travel_mode: mode,
    });
    if (error || !tripId) {
      throw new Error(error?.message ?? "Failed to create trip in Supabase");
    }
    // Cache coordinates if known
    const originCoords = lookupKnownLocation(input.origin);
    const destCoords = lookupKnownLocation(input.destination);
    if (originCoords) {
      await supabase
        .from("route_stops")
        .update(originCoords)
        .eq("trip_id", tripId)
        .eq("stop_order", 0);
    }
    if (destCoords) {
      await supabase
        .from("route_stops")
        .update(destCoords)
        .eq("trip_id", tripId)
        .eq("stop_order", 1);
    }

    const createdBundle = await getTripBundle(tripId);
    if (!createdBundle) {
      throw new Error(
        "Trip created in database, but could not be read back. Verify RLS policies and SUPABASE_SERVICE_ROLE_KEY."
      );
    }
    return createdBundle;
  }

  return runWithLock(async () => {
    const db = await readLocalDb();
    const tripId = crypto.randomUUID();
    const now = new Date().toISOString();

    let uniqueCode = joinCode;
    while (Object.values(db.trips).some((t) => t.join_code === uniqueCode)) {
      uniqueCode = generateJoinCode();
    }

    const trip: Trip = {
      id: tripId,
      name: input.name.trim(),
      origin: input.origin.trim(),
      destination: input.destination.trim(),
      start_date: input.start_date,
      end_date: input.end_date,
      base_currency: input.base_currency,
      join_code: uniqueCode,
      status: "active",
      is_demo: false,
      created_by: input.creator_user_id,
      created_at: now,
    };

    const adminMember: TripMember = {
      id: crypto.randomUUID(),
      trip_id: tripId,
      user_id: input.creator_user_id,
      display_name: input.creator_name.trim(),
      avatar_color: input.creator_color,
      role: "admin",
      joined_at: `${input.start_date}T08:00:00.000Z`,
      left_at: null,
      status: "active",
    };

    const originCoords = lookupKnownLocation(input.origin);
    const destCoords = lookupKnownLocation(input.destination);

    const originStop: RouteStop = {
      id: crypto.randomUUID(),
      trip_id: tripId,
      location_name: input.origin.trim(),
      stop_order: 0,
      arrival_datetime: `${input.start_date}T08:00:00.000Z`,
      departure_datetime: `${input.start_date}T09:00:00.000Z`,
      duration_notes: "Trip Origin",
      notes: "",
      travel_mode_to_next: mode,
      lat: originCoords?.lat ?? null,
      lng: originCoords?.lng ?? null,
    };

    const destStop: RouteStop = {
      id: crypto.randomUUID(),
      trip_id: tripId,
      location_name: input.destination.trim(),
      stop_order: 1,
      arrival_datetime: `${input.end_date}T12:00:00.000Z`,
      departure_datetime: `${input.end_date}T18:00:00.000Z`,
      duration_notes: "Final Destination",
      notes: "",
      travel_mode_to_next: null,
      lat: destCoords?.lat ?? null,
      lng: destCoords?.lng ?? null,
    };

    db.trips[tripId] = trip;
    db.members[adminMember.id] = adminMember;
    db.stops[originStop.id] = originStop;
    db.stops[destStop.id] = destStop;

    await writeLocalDb(db);
    return assembleLocalBundle(db, tripId)!;
  });
}

export async function updateTripStatus(
  tripId: string,
  status: "active" | "closed"
): Promise<TripBundle> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient()!;
    const { error } = await supabase.from("trips").update({ status }).eq("id", tripId);
    if (error) throw new Error(error.message);
    const createdBundle = await getTripBundle(tripId);
    if (!createdBundle) {
      throw new Error(
        "Trip created in database, but could not be read back. Verify RLS policies and SUPABASE_SERVICE_ROLE_KEY."
      );
    }
    return createdBundle;
  }

  return runWithLock(async () => {
    const db = await readLocalDb();
    const trip = db.trips[tripId];
    if (!trip) throw new Error("Trip not found");
    trip.status = status;
    await writeLocalDb(db);
    emitTripUpdate(tripId, "trip_status");
    return assembleLocalBundle(db, tripId)!;
  });
}

export async function joinTrip(input: {
  tripId: string;
  userId: string;
  displayName: string;
  avatarColor: string;
  joinedAt?: string;
}): Promise<{ bundle: TripBundle; member: TripMember }> {
  const joinedAt = input.joinedAt ?? new Date().toISOString();

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient()!;
    const { data: existing } = await supabase
      .from("trip_members")
      .select("*")
      .eq("trip_id", input.tripId)
      .eq("user_id", input.userId)
      .maybeSingle();

    if (existing) {
      return {
        bundle: (await getTripBundle(input.tripId))!,
        member: existing as TripMember,
      };
    }

    const { data: inserted, error } = await supabase
      .from("trip_members")
      .insert({
        trip_id: input.tripId,
        user_id: input.userId,
        display_name: input.displayName.trim(),
        avatar_color: input.avatarColor,
        role: "member",
        joined_at: joinedAt,
        status: "active",
      })
      .select("*")
      .single();

    if (error) throw new Error(error.message);
    return {
      bundle: (await getTripBundle(input.tripId))!,
      member: inserted as TripMember,
    };
  }

  return runWithLock(async () => {
    const db = await readLocalDb();
    const trip = db.trips[input.tripId];
    if (!trip) throw new Error("Trip not found");

    const existing = Object.values(db.members).find(
      (m) => m.trip_id === input.tripId && m.user_id === input.userId
    );
    if (existing) {
      return { bundle: assembleLocalBundle(db, input.tripId)!, member: existing };
    }

    const member: TripMember = {
      id: crypto.randomUUID(),
      trip_id: input.tripId,
      user_id: input.userId,
      display_name: input.displayName.trim(),
      avatar_color: input.avatarColor,
      role: "member",
      joined_at: joinedAt,
      left_at: null,
      status: "active",
    };

    db.members[member.id] = member;
    await writeLocalDb(db);
    emitTripUpdate(input.tripId, "member_joined");
    return { bundle: assembleLocalBundle(db, input.tripId)!, member };
  });
}

export async function updateTripMember(input: {
  tripId: string;
  memberId: string;
  role?: MemberRole;
  status?: MemberStatus;
  joined_at?: string;
  left_at?: string | null;
  display_name?: string;
}): Promise<TripBundle> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient()!;
    const updates: Partial<TripMember> = {};
    if (input.role !== undefined) updates.role = input.role;
    if (input.status !== undefined) updates.status = input.status;
    if (input.joined_at !== undefined) updates.joined_at = input.joined_at;
    if (input.left_at !== undefined) updates.left_at = input.left_at;
    if (input.display_name !== undefined) updates.display_name = input.display_name;

    const { error } = await supabase
      .from("trip_members")
      .update(updates)
      .eq("id", input.memberId)
      .eq("trip_id", input.tripId);
    if (error) throw new Error(error.message);
    return (await getTripBundle(input.tripId))!;
  }

  return runWithLock(async () => {
    const db = await readLocalDb();
    const member = db.members[input.memberId];
    if (!member || member.trip_id !== input.tripId) {
      throw new Error("Member not found");
    }
    if (input.role !== undefined) member.role = input.role;
    if (input.status !== undefined) member.status = input.status;
    if (input.joined_at !== undefined) member.joined_at = input.joined_at;
    if (input.left_at !== undefined) member.left_at = input.left_at;
    if (input.display_name !== undefined) member.display_name = input.display_name;

    await writeLocalDb(db);
    emitTripUpdate(input.tripId, "member_updated");
    return assembleLocalBundle(db, input.tripId)!;
  });
}

export async function removeTripMember(tripId: string, memberId: string): Promise<TripBundle> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient()!;
    const { data: referenced } = await supabase
      .from("expenses")
      .select("id")
      .eq("paid_by_member_id", memberId)
      .limit(1);
    if (referenced && referenced.length > 0) {
      throw new Error("Cannot remove a member who paid for existing expenses. Mark them as Left instead.");
    }
    const { data: splitRef } = await supabase
      .from("expense_splits")
      .select("id")
      .eq("member_id", memberId)
      .limit(1);
    if (splitRef && splitRef.length > 0) {
      throw new Error("Cannot remove a member included in existing expense splits. Mark them as Left instead.");
    }
    const { error } = await supabase
      .from("trip_members")
      .delete()
      .eq("id", memberId)
      .eq("trip_id", tripId);
    if (error) throw new Error(error.message);
    const createdBundle = await getTripBundle(tripId);
    if (!createdBundle) {
      throw new Error(
        "Trip created in database, but could not be read back. Verify RLS policies and SUPABASE_SERVICE_ROLE_KEY."
      );
    }
    return createdBundle;
  }

  return runWithLock(async () => {
    const db = await readLocalDb();
    const member = db.members[memberId];
    if (!member || member.trip_id !== tripId) throw new Error("Member not found");

    const hasPaid = Object.values(db.expenses).some((e) => e.paid_by_member_id === memberId);
    const hasSplit = Object.values(db.splits).some((s) => s.member_id === memberId);
    if (hasPaid || hasSplit) {
      throw new Error(
        "Cannot remove a member tied to existing expenses. Mark them as Left instead so history stays accurate."
      );
    }

    delete db.members[memberId];
    await writeLocalDb(db);
    emitTripUpdate(tripId, "member_removed");
    return assembleLocalBundle(db, tripId)!;
  });
}

export async function insertRouteStop(input: {
  tripId: string;
  location_name: string;
  after_stop_id?: string | null;
  arrival_datetime?: string | null;
  departure_datetime?: string | null;
  duration_notes?: string | null;
  notes?: string | null;
  travel_mode_to_next?: TravelMode | null;
}): Promise<TripBundle> {
  const coords = lookupKnownLocation(input.location_name);

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient()!;
    const { error } = await supabase.rpc("insert_route_stop_atomic", {
      p_trip_id: input.tripId,
      p_location_name: input.location_name.trim(),
      p_after_stop_id: input.after_stop_id ?? null,
      p_arrival_datetime: input.arrival_datetime ?? null,
      p_departure_datetime: input.departure_datetime ?? null,
      p_duration_notes: input.duration_notes ?? null,
      p_notes: input.notes ?? null,
      p_travel_mode_to_next: input.travel_mode_to_next ?? "car_cab",
      p_lat: coords?.lat ?? null,
      p_lng: coords?.lng ?? null,
    });
    if (error) throw new Error(error.message);
    return (await getTripBundle(input.tripId))!;
  }

  return runWithLock(async () => {
    const db = await readLocalDb();
    const existingStops = Object.values(db.stops)
      .filter((s) => s.trip_id === input.tripId)
      .sort((a, b) => a.stop_order - b.stop_order);

    let newOrder = existingStops.length > 0 ? existingStops[existingStops.length - 1].stop_order + 1 : 0;
    let travelModeToNext: TravelMode | null = input.travel_mode_to_next ?? null;

    if (input.after_stop_id) {
      const idx = existingStops.findIndex((s) => s.id === input.after_stop_id);
      if (idx === -1) throw new Error("Reference stop not found");
      const prev = existingStops[idx];
      const next = existingStops[idx + 1];

      if (next) {
        newOrder = (prev.stop_order + next.stop_order) / 2;
        travelModeToNext = input.travel_mode_to_next ?? "car_cab";
      } else {
        newOrder = prev.stop_order + 1;
        prev.travel_mode_to_next = prev.travel_mode_to_next ?? "car_cab";
        travelModeToNext = null;
      }
      if (!prev.travel_mode_to_next) {
        prev.travel_mode_to_next = "car_cab";
      }
    } else if (existingStops.length > 0) {
      const last = existingStops[existingStops.length - 1];
      last.travel_mode_to_next = last.travel_mode_to_next ?? "car_cab";
      travelModeToNext = null;
    }

    const stop: RouteStop = {
      id: crypto.randomUUID(),
      trip_id: input.tripId,
      location_name: input.location_name.trim(),
      stop_order: newOrder,
      arrival_datetime: input.arrival_datetime ?? null,
      departure_datetime: input.departure_datetime ?? null,
      duration_notes: input.duration_notes ?? null,
      notes: input.notes ?? null,
      travel_mode_to_next: travelModeToNext,
      lat: coords?.lat ?? null,
      lng: coords?.lng ?? null,
    };

    db.stops[stop.id] = stop;
    await writeLocalDb(db);
    emitTripUpdate(input.tripId, "stop_inserted");
    return assembleLocalBundle(db, input.tripId)!;
  });
}

export async function updateRouteStop(input: {
  tripId: string;
  stopId: string;
  location_name?: string;
  arrival_datetime?: string | null;
  departure_datetime?: string | null;
  duration_notes?: string | null;
  notes?: string | null;
  travel_mode_to_next?: TravelMode | null;
  lat?: number | null;
  lng?: number | null;
}): Promise<TripBundle> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient()!;
    const updates: Partial<RouteStop> = {};
    if (input.location_name !== undefined) {
      updates.location_name = input.location_name.trim();
      const coords = lookupKnownLocation(input.location_name);
      if (coords) {
        updates.lat = coords.lat;
        updates.lng = coords.lng;
      }
    }
    if (input.arrival_datetime !== undefined) updates.arrival_datetime = input.arrival_datetime;
    if (input.departure_datetime !== undefined) updates.departure_datetime = input.departure_datetime;
    if (input.duration_notes !== undefined) updates.duration_notes = input.duration_notes;
    if (input.notes !== undefined) updates.notes = input.notes;
    if (input.travel_mode_to_next !== undefined) updates.travel_mode_to_next = input.travel_mode_to_next;
    if (input.lat !== undefined) updates.lat = input.lat;
    if (input.lng !== undefined) updates.lng = input.lng;

    const { error } = await supabase
      .from("route_stops")
      .update(updates)
      .eq("id", input.stopId)
      .eq("trip_id", input.tripId);
    if (error) throw new Error(error.message);
    return (await getTripBundle(input.tripId))!;
  }

  return runWithLock(async () => {
    const db = await readLocalDb();
    const stop = db.stops[input.stopId];
    if (!stop || stop.trip_id !== input.tripId) throw new Error("Stop not found");

    if (input.location_name !== undefined) {
      stop.location_name = input.location_name.trim();
      const coords = lookupKnownLocation(input.location_name);
      stop.lat = coords?.lat ?? null;
      stop.lng = coords?.lng ?? null;
    }
    if (input.arrival_datetime !== undefined) stop.arrival_datetime = input.arrival_datetime;
    if (input.departure_datetime !== undefined) stop.departure_datetime = input.departure_datetime;
    if (input.duration_notes !== undefined) stop.duration_notes = input.duration_notes;
    if (input.notes !== undefined) stop.notes = input.notes;
    if (input.travel_mode_to_next !== undefined) stop.travel_mode_to_next = input.travel_mode_to_next;
    if (input.lat !== undefined) stop.lat = input.lat;
    if (input.lng !== undefined) stop.lng = input.lng;

    await writeLocalDb(db);
    emitTripUpdate(input.tripId, "stop_updated");
    return assembleLocalBundle(db, input.tripId)!;
  });
}

export async function deleteRouteStop(tripId: string, stopId: string): Promise<TripBundle> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient()!;
    const { data: stops } = await supabase
      .from("route_stops")
      .select("id")
      .eq("trip_id", tripId)
      .order("stop_order", { ascending: true });
    if (!stops || stops.length <= 2) {
      throw new Error("A trip must keep at least an origin and a destination stop.");
    }
    const remainingIds = stops.map((s) => s.id).filter((id) => id !== stopId);
    await supabase.from("route_stops").delete().eq("id", stopId).eq("trip_id", tripId);
    await supabase.rpc("reorder_route_stops_atomic", {
      p_trip_id: tripId,
      p_stop_ids: remainingIds,
    });
    const createdBundle = await getTripBundle(tripId);
    if (!createdBundle) {
      throw new Error(
        "Trip created in database, but could not be read back. Verify RLS policies and SUPABASE_SERVICE_ROLE_KEY."
      );
    }
    return createdBundle;
  }

  return runWithLock(async () => {
    const db = await readLocalDb();
    const stops = Object.values(db.stops)
      .filter((s) => s.trip_id === tripId)
      .sort((a, b) => a.stop_order - b.stop_order);
    if (stops.length <= 2) {
      throw new Error("A trip must keep at least an origin and a destination stop.");
    }
    delete db.stops[stopId];
    const remaining = stops.filter((s) => s.id !== stopId);
    remaining.forEach((s, idx) => {
      s.stop_order = idx;
      s.travel_mode_to_next = idx === remaining.length - 1 ? null : s.travel_mode_to_next ?? "car_cab";
    });

    await writeLocalDb(db);
    emitTripUpdate(tripId, "stop_deleted");
    return assembleLocalBundle(db, tripId)!;
  });
}

export async function reorderRouteStops(
  tripId: string,
  orderedStopIds: string[]
): Promise<TripBundle> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient()!;
    const { error } = await supabase.rpc("reorder_route_stops_atomic", {
      p_trip_id: tripId,
      p_stop_ids: orderedStopIds,
    });
    if (error) throw new Error(error.message);
    const createdBundle = await getTripBundle(tripId);
    if (!createdBundle) {
      throw new Error(
        "Trip created in database, but could not be read back. Verify RLS policies and SUPABASE_SERVICE_ROLE_KEY."
      );
    }
    return createdBundle;
  }

  return runWithLock(async () => {
    const db = await readLocalDb();
    orderedStopIds.forEach((id, idx) => {
      const stop = db.stops[id];
      if (stop && stop.trip_id === tripId) {
        stop.stop_order = idx;
        stop.travel_mode_to_next =
          idx === orderedStopIds.length - 1 ? null : stop.travel_mode_to_next ?? "car_cab";
      }
    });
    await writeLocalDb(db);
    emitTripUpdate(tripId, "stops_reordered");
    return assembleLocalBundle(db, tripId)!;
  });
}

export async function addExpense(input: {
  tripId: string;
  title: string;
  amount: number; // integer minor units
  category: ExpenseCategory;
  expense_date: string;
  paid_by_member_id: string;
  split_type: SplitType;
  is_upfront_fixed: boolean;
  created_by_user_id?: string | null;
  participant_member_ids?: string[];
  exact_splits?: { member_id: string; owed_amount: number }[];
}): Promise<TripBundle> {
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    throw new Error("Expense amount must be a positive integer in minor units.");
  }

  const computedSplits =
    input.split_type === "equal"
      ? calculateEqualSplits(input.amount, input.participant_member_ids ?? [])
      : input.exact_splits ?? [];

  const validation = validateExactSplits(input.amount, computedSplits);
  if (!validation.valid) {
    throw new Error(validation.error ?? "Invalid split totals.");
  }

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient()!;
    const { error } = await supabase.rpc("add_expense_atomic", {
      p_trip_id: input.tripId,
      p_title: input.title.trim(),
      p_amount: input.amount,
      p_category: input.category,
      p_expense_date: input.expense_date,
      p_paid_by_member_id: input.paid_by_member_id,
      p_split_type: input.split_type,
      p_is_upfront_fixed: input.is_upfront_fixed,
      p_created_by_user_id: input.created_by_user_id ?? null,
      p_splits: computedSplits,
    });
    if (error) throw new Error(error.message);
    return (await getTripBundle(input.tripId))!;
  }

  return runWithLock(async () => {
    const db = await readLocalDb();
    const trip = db.trips[input.tripId];
    if (!trip) throw new Error("Trip not found");
    if (trip.status !== "active") {
      throw new Error("Cannot add expenses to a closed trip. Reopen the trip first.");
    }

    const expenseId = crypto.randomUUID();
    db.expenses[expenseId] = {
      id: expenseId,
      trip_id: input.tripId,
      title: input.title.trim(),
      amount: input.amount,
      category: input.category,
      expense_date: input.expense_date,
      paid_by_member_id: input.paid_by_member_id,
      split_type: input.split_type,
      is_upfront_fixed: input.is_upfront_fixed,
      created_by_user_id: input.created_by_user_id ?? null,
      created_at: new Date().toISOString(),
    };

    for (const sp of computedSplits) {
      const splitId = crypto.randomUUID();
      db.splits[splitId] = {
        id: splitId,
        expense_id: expenseId,
        member_id: sp.member_id,
        owed_amount: sp.owed_amount,
      };
    }

    await writeLocalDb(db);
    emitTripUpdate(input.tripId, "expense_added");
    return assembleLocalBundle(db, input.tripId)!;
  });
}

export async function deleteExpense(tripId: string, expenseId: string): Promise<TripBundle> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseServerClient()!;
    const { error } = await supabase
      .from("expenses")
      .delete()
      .eq("id", expenseId)
      .eq("trip_id", tripId);
    if (error) throw new Error(error.message);
    const createdBundle = await getTripBundle(tripId);
    if (!createdBundle) {
      throw new Error(
        "Trip created in database, but could not be read back. Verify RLS policies and SUPABASE_SERVICE_ROLE_KEY."
      );
    }
    return createdBundle;
  }

  return runWithLock(async () => {
    const db = await readLocalDb();
    const expense = db.expenses[expenseId];
    if (!expense || expense.trip_id !== tripId) throw new Error("Expense not found");
    delete db.expenses[expenseId];
    for (const [id, sp] of Object.entries(db.splits)) {
      if (sp.expense_id === expenseId) delete db.splits[id];
    }
    await writeLocalDb(db);
    emitTripUpdate(tripId, "expense_deleted");
    return assembleLocalBundle(db, tripId)!;
  });
}
