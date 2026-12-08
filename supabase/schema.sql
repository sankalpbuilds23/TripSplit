-- ============================================================================
-- TripSplit — PostgreSQL / Supabase Complete Schema, Indexes, RLS & Atomic RPCs
-- Run this once in the Supabase SQL Editor to provision the database.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. TRIPS
create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  origin text not null,
  destination text not null,
  start_date date not null,
  end_date date not null,
  base_currency text not null default 'INR',
  join_code text not null unique,
  status text not null default 'active' check (status in ('active', 'closed')),
  is_demo boolean not null default false,
  created_by text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_trips_join_code on public.trips (join_code);
create index if not exists idx_trips_created_at on public.trips (created_at desc);

-- 2. TRIP MEMBERS
create table if not exists public.trip_members (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id text not null,
  display_name text not null,
  avatar_color text not null default '#4F46E5',
  role text not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  left_at timestamptz null,
  status text not null default 'active' check (status in ('active', 'left')),
  unique (trip_id, user_id)
);

create index if not exists idx_trip_members_trip_id on public.trip_members (trip_id);
create index if not exists idx_trip_members_user_id on public.trip_members (user_id);

-- 3. ROUTE STOPS
create table if not exists public.route_stops (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  location_name text not null,
  stop_order double precision not null,
  arrival_datetime timestamptz null,
  departure_datetime timestamptz null,
  duration_notes text null,
  notes text null,
  travel_mode_to_next text null check (
    travel_mode_to_next in ('car_cab', 'bus', 'train', 'flight', 'bike', 'walking')
  ),
  lat double precision null,
  lng double precision null,
  created_at timestamptz not null default now()
);

create index if not exists idx_route_stops_trip_order on public.route_stops (trip_id, stop_order);

-- 4. EXPENSES (amounts stored in integer minor units: paise / cents)
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  title text not null,
  amount bigint not null check (amount > 0),
  category text not null check (
    category in ('stay', 'food', 'transport', 'activities', 'shopping', 'other')
  ),
  expense_date date not null,
  paid_by_member_id uuid not null references public.trip_members(id) on delete restrict,
  split_type text not null check (split_type in ('equal', 'exact')),
  is_upfront_fixed boolean not null default false,
  created_by_user_id text null,
  created_at timestamptz not null default now()
);

create index if not exists idx_expenses_trip_date on public.expenses (trip_id, expense_date desc);

-- 5. EXPENSE SPLITS
create table if not exists public.expense_splits (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id) on delete cascade,
  member_id uuid not null references public.trip_members(id) on delete restrict,
  owed_amount bigint not null check (owed_amount >= 0),
  unique (expense_id, member_id)
);

create index if not exists idx_expense_splits_expense_id on public.expense_splits (expense_id);
create index if not exists idx_expense_splits_member_id on public.expense_splits (member_id);

-- ============================================================================
-- REALTIME PUBLICATION
-- ============================================================================
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'trips'
  ) then
    alter publication supabase_realtime add table public.trips;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'trip_members'
  ) then
    alter publication supabase_realtime add table public.trip_members;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'route_stops'
  ) then
    alter publication supabase_realtime add table public.route_stops;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'expenses'
  ) then
    alter publication supabase_realtime add table public.expenses;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'expense_splits'
  ) then
    alter publication supabase_realtime add table public.expense_splits;
  end if;
end $$;

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- Supports Supabase Auth users and frictionless Guest / Join Code collaboration
-- via Next.js server routes or client anon key scoped by trip ID / join code.
-- ============================================================================
alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.route_stops enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;

-- Drop existing policies if re-running script
drop policy if exists "trips_public_collab" on public.trips;
drop policy if exists "trip_members_public_collab" on public.trip_members;
drop policy if exists "route_stops_public_collab" on public.route_stops;
drop policy if exists "expenses_public_collab" on public.expenses;
drop policy if exists "expense_splits_public_collab" on public.expense_splits;

create policy "trips_public_collab" on public.trips
  for all using (true) with check (true);

create policy "trip_members_public_collab" on public.trip_members
  for all using (true) with check (true);

create policy "route_stops_public_collab" on public.route_stops
  for all using (true) with check (true);

create policy "expenses_public_collab" on public.expenses
  for all using (true) with check (true);

create policy "expense_splits_public_collab" on public.expense_splits
  for all using (true) with check (true);

-- Explicit PostgreSQL role grants for PostgREST / Supabase API access
grant usage on schema public to postgres, anon, authenticated, service_role;
grant all privileges on all tables in schema public to postgres, anon, authenticated, service_role;
grant all privileges on all sequences in schema public to postgres, anon, authenticated, service_role;
grant execute on all functions in schema public to postgres, anon, authenticated, service_role;

-- ============================================================================
-- ATOMIC RPC FUNCTIONS (Concurrency-safe transactions)
-- ============================================================================

-- 1. Atomically create a trip, its admin member, and Origin + Destination stops
create or replace function public.create_trip_atomic(
  p_name text,
  p_origin text,
  p_destination text,
  p_start_date date,
  p_end_date date,
  p_base_currency text,
  p_join_code text,
  p_creator_user_id text,
  p_creator_name text,
  p_creator_color text default '#4F46E5',
  p_travel_mode text default 'train'
)
returns uuid
language plpgsql
security definer
as $$
declare
  v_trip_id uuid;
begin
  insert into public.trips (
    name, origin, destination, start_date, end_date,
    base_currency, join_code, status, created_by
  ) values (
    p_name, p_origin, p_destination, p_start_date, p_end_date,
    p_base_currency, upper(p_join_code), 'active', p_creator_user_id
  )
  returning id into v_trip_id;

  insert into public.trip_members (
    trip_id, user_id, display_name, avatar_color, role, joined_at, status
  ) values (
    v_trip_id, p_creator_user_id, p_creator_name, p_creator_color, 'admin',
    p_start_date::timestamptz, 'active'
  );

  insert into public.route_stops (
    trip_id, location_name, stop_order, arrival_datetime, departure_datetime,
    duration_notes, travel_mode_to_next
  ) values (
    v_trip_id, p_origin, 0, p_start_date::timestamptz, p_start_date::timestamptz,
    'Trip Origin', p_travel_mode
  );

  insert into public.route_stops (
    trip_id, location_name, stop_order, arrival_datetime, departure_datetime,
    duration_notes, travel_mode_to_next
  ) values (
    v_trip_id, p_destination, 1, p_end_date::timestamptz, p_end_date::timestamptz,
    'Final Destination', null
  );

  return v_trip_id;
end;
$$;

-- 2. Atomically insert a route stop between any two existing stops (or at end)
create or replace function public.insert_route_stop_atomic(
  p_trip_id uuid,
  p_location_name text,
  p_after_stop_id uuid default null,
  p_arrival_datetime timestamptz default null,
  p_departure_datetime timestamptz default null,
  p_duration_notes text default null,
  p_notes text default null,
  p_travel_mode_to_next text default 'car_cab',
  p_lat double precision default null,
  p_lng double precision default null
)
returns uuid
language plpgsql
security definer
as $$
declare
  v_after_order double precision;
  v_next_order double precision;
  v_new_order double precision;
  v_stop_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext(p_trip_id::text));

  if p_after_stop_id is null then
    select coalesce(max(stop_order), -1) + 1 into v_new_order
    from public.route_stops
    where trip_id = p_trip_id;
  else
    select stop_order into v_after_order
    from public.route_stops
    where id = p_after_stop_id and trip_id = p_trip_id;

    if v_after_order is null then
      raise exception 'Reference stop not found';
    end if;

    select min(stop_order) into v_next_order
    from public.route_stops
    where trip_id = p_trip_id and stop_order > v_after_order;

    if v_next_order is null then
      v_new_order := v_after_order + 1;
    else
      v_new_order := (v_after_order + v_next_order) / 2.0;
    end if;
  end if;

  insert into public.route_stops (
    trip_id, location_name, stop_order, arrival_datetime, departure_datetime,
    duration_notes, notes, travel_mode_to_next, lat, lng
  ) values (
    p_trip_id, p_location_name, v_new_order, p_arrival_datetime, p_departure_datetime,
    p_duration_notes, p_notes, p_travel_mode_to_next, p_lat, p_lng
  )
  returning id into v_stop_id;

  -- Ensure previous stop has a travel mode if it previously was final destination
  if p_after_stop_id is not null then
    update public.route_stops
    set travel_mode_to_next = coalesce(travel_mode_to_next, 'car_cab')
    where id = p_after_stop_id;
  end if;

  return v_stop_id;
end;
$$;

-- 3. Atomically reorder route stops cleanly
create or replace function public.reorder_route_stops_atomic(
  p_trip_id uuid,
  p_stop_ids uuid[]
)
returns void
language plpgsql
security definer
as $$
declare
  v_idx int;
  v_len int;
begin
  perform pg_advisory_xact_lock(hashtext(p_trip_id::text));
  v_len := array_length(p_stop_ids, 1);
  if v_len is null then
    return;
  end if;

  for v_idx in 1..v_len loop
    update public.route_stops
    set
      stop_order = v_idx - 1,
      travel_mode_to_next = case
        when v_idx = v_len then null
        else coalesce(travel_mode_to_next, 'car_cab')
      end
    where id = p_stop_ids[v_idx] and trip_id = p_trip_id;
  end loop;
end;
$$;

-- 4. Atomically add an expense and its exact minor-unit splits
create or replace function public.add_expense_atomic(
  p_trip_id uuid,
  p_title text,
  p_amount bigint,
  p_category text,
  p_expense_date date,
  p_paid_by_member_id uuid,
  p_split_type text,
  p_is_upfront_fixed boolean,
  p_created_by_user_id text,
  p_splits jsonb -- array of { "member_id": uuid, "owed_amount": bigint }
)
returns uuid
language plpgsql
security definer
as $$
declare
  v_expense_id uuid;
  v_split_sum bigint;
  v_trip_status text;
begin
  select status into v_trip_status from public.trips where id = p_trip_id;
  if v_trip_status is null then
    raise exception 'Trip not found';
  end if;
  if v_trip_status <> 'active' then
    raise exception 'Cannot add expense to a closed trip';
  end if;

  select coalesce(sum((item->>'owed_amount')::bigint), 0)
  into v_split_sum
  from jsonb_array_elements(p_splits) as item;

  if v_split_sum <> p_amount then
    raise exception 'Split total (%) does not match expense amount (%)', v_split_sum, p_amount;
  end if;

  insert into public.expenses (
    trip_id, title, amount, category, expense_date,
    paid_by_member_id, split_type, is_upfront_fixed, created_by_user_id
  ) values (
    p_trip_id, p_title, p_amount, p_category, p_expense_date,
    p_paid_by_member_id, p_split_type, p_is_upfront_fixed, p_created_by_user_id
  )
  returning id into v_expense_id;

  insert into public.expense_splits (expense_id, member_id, owed_amount)
  select
    v_expense_id,
    (item->>'member_id')::uuid,
    (item->>'owed_amount')::bigint
  from jsonb_array_elements(p_splits) as item;

  return v_expense_id;
end;
$$;
