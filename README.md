# TripSplit — Collaborative Group Trip Planner & Smart Expense Settlement

**TripSplit** is a production-ready, multi-user collaborative web application that lets groups plan multi-stop trips with varied travel modes, collaborate with members who join or leave mid-trip, track shared expenses using deterministic fairness rules, and generate an automated end-of-trip financial analysis with debt-simplified settlements. Try it: https://tripsplit23.vercel.app

---

## 0. Chosen Vertical & Assumptions Made

- **Chosen Challenge Vertical:** **TripSplit** (Collaborative Group Trip Planner with Multi-Stop Routes and Smart Expense Settlement).
- **How the Solution Works:**
  1. **Plan:** A Trip Admin creates a trip (or launches the pre-filled **Rajasthan Trip** demo) and invites friends via a 6-character join code or `/join/[code]` link.
  2. **Collaborate:** Group members insert intermediate stops anywhere along the route, reorder stops, select travel modes per segment, and inspect the live Leaflet route map.
  3. **Track:** Anyone logs shared or upfront-fixed expenses in ≤2 taps; the deterministic eligibility engine auto-filters late joiners and early leavers by expense date while showing live running balances across all connected browsers via Supabase Realtime (or SSE in local mode).
  4. **Settle:** Closing the trip renders KPI cards, category/day/member charts, and a greedy min-cash-flow settlement plan with CSV export and WhatsApp-ready summary copy.
- **Assumptions Made:**
  1. **Single Base Currency per Trip:** All expenses in a trip are recorded in the trip's `base_currency` and stored as integer minor units (`paise`/`cents`) to eliminate floating-point drift.
  2. **Date-Level Membership Eligibility:** Member join (`joined_at`) and exit (`left_at`) boundaries are normalized to `YYYY-MM-DD` calendar dates so a member who joins on Day 4 participates in all Day 4+ expenses (and Admins can override manually or backdate `joined_at` anytime).
  3. **Single Payer per Expense:** Each expense has one primary payer and any subset of split participants (equal or exact minor-unit amounts).
  4. **Deterministic Financial Execution:** Financial calculations never invoke an LLM; optional `GEMINI_API_KEY` / `OPENAI_API_KEY` is strictly isolated to local food & sightseeing suggestions with curated offline fallbacks.
  5. **Frictionless Onboarding:** Evaluators and travelers can collaborate immediately via Guest Name + Join Code (persisted in session/local storage tied to database member records) or optional Supabase Email Magic Link / Google Auth.

---

## 1. Project Overview & Live Architecture

Real group trips are rarely simple A-to-B journeys with a static group:
- **Multi-Stop Collaborative Itinerary:** Groups start with an Origin and Destination, then insert intermediate stops anywhere along the route (e.g., inserting *Ajmer* between *Jaipur* and *Pushkar*), reorder stops via drag-and-drop or arrows, and assign travel modes (**Train, Car/Cab, Bus, Flight, Bike/Two-Wheeler, Walking**) to every consecutive journey segment.
- **Dynamic Group Membership:** Friends can join mid-trip via a 6-character join code (`/join/[join_code]`) or shareable invite link, or be marked as **Left/Inactive** from a specific date.
- **Real-Time Multi-User Sync:**
  - **Supabase Mode (Production):** Uses PostgreSQL + Supabase Realtime (`postgres_changes` across all 5 tables) + atomic PostgreSQL RPC functions (`create_trip_atomic`, `insert_route_stop_atomic`, `reorder_route_stops_atomic`, `add_expense_atomic`) with advisory locks so concurrent edits never collide or corrupt data.
  - **Zero-Config Local Persistence Mode:** When Supabase keys are not set, TripSplit runs out-of-the-box using an atomic mutex-serialized JSON store + Server-Sent Events (`/api/trips/[id]/events`) so multi-tab collaboration works immediately for evaluation.
- **Deterministic Financial Engine:** 100% of expense splits, minor-unit rounding, live running balances, and debt-simplification transfers execute in deterministic TypeScript (`src/lib/finance.ts`)—never via an LLM.

---

## 2. Tech Stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Icons & Charts:** Lucide React, Recharts (Donut, Bar, Grouped Paid-vs-Consumed charts)
- **Maps & Geocoding:** Leaflet + OpenStreetMap tiles + Nominatim geocoding (zero API key required)
- **Backend & Database:** Supabase (PostgreSQL, Realtime, Row Level Security, Auth) with zero-config local/SSE fallback
- **Testing:** Vitest unit test suite covering all financial & edge-case guarantees

---

## 3. Database Schema & Setup Instructions

### Option A: Quick Local / Zero-Config Start (Immediate Evaluation)
```bash
npm install
npm run dev
```
Open `http://localhost:3000` and click **"Launch Live Demo Trip"** to open the pre-populated **Rajasthan Trip** (`RAJ626`).

### Option B: Production Setup with Supabase & Vercel
1. Create a free project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor** in Supabase and run the entire [`supabase/schema.sql`](supabase/schema.sql) script. This provisions:
   - Normalized tables: `trips`, `trip_members`, `route_stops`, `expenses`, `expense_splits`
   - Indexes on join codes, trip IDs, stop ordering, and expense dates
   - Supabase Realtime publication for all 5 tables
   - Atomic PostgreSQL RPCs (`create_trip_atomic`, `insert_route_stop_atomic`, `reorder_route_stops_atomic`, `add_expense_atomic`)
3. Copy `.env.example` to `.env.local` and fill in your Supabase credentials:
   ```bash
   cp .env.example .env.local
   ```
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (optional, recommended for server-side routes)
   - `GEMINI_API_KEY` or `OPENAI_API_KEY` (optional, for AI stop suggestions)
4. Deploy to **Vercel**: connect the repository, add the environment variables above in Project Settings, and deploy.

---

## 4. Core Deterministic Algorithms (`src/lib/finance.ts`)

### A. Late-Joiner & Early-Leaver Eligibility Engine
Every trip member stores `joined_at` and an optional `left_at` timestamp, normalized to `YYYY-MM-DD` via `toDateKey()`. When logging an expense on `expense_date`, `evaluateMemberEligibility()` computes:
```text
eligible = (joined_at <= expense_date) AND (left_at IS NULL OR left_at >= expense_date)
```
- **Late Joiners:** A member joining on Day 4 (`2026-12-04`) is automatically unchecked for Day 1–3 expenses and badged `"Joined Day 4 — excluded by default"`.
- **Early Leavers:** A member marked as Left on Day 3 (`2026-12-03`) is included up through Day 3 and automatically excluded from Day 4+ expenses with badge `"Left Day 3 — excluded by default"`.
- **Admin Override:** Admins or expense creators can manually check/override any member if they intentionally want to include them in a specific shared cost (e.g., an upfront booking).

### B. Minor-Unit Integer Penny/Paisa Rounding
Floating-point arithmetic (`0.1 + 0.2 !== 0.3`) is completely avoided:
1. All currency amounts are converted to **integer minor units** (`paise` / `cents`) via `Math.round(major * 100)`.
2. For an **Equal Split** of $T$ minor units across $N$ selected participants (`calculateEqualSplits`):
   $$\text{baseShare} = \left\lfloor \frac{T}{N} \right\rfloor, \quad R = T \bmod N$$
   The first $R$ participants receive `baseShare + 1`, and the remaining $N - R$ receive `baseShare`.
   - Example: ₹100.00 (`10000` paise) split 3 ways = `3334 + 3333 + 3333` (`₹33.34 + ₹33.33 + ₹33.33 = ₹100.00`).
   - $\sum \text{splits} \equiv T$ is guaranteed in 100% of cases.
3. For **Exact Splits**, `validateExactSplits()` enforces on both client and server (and inside PostgreSQL `add_expense_atomic`) that $\sum \text{owed\_amount} === T$.

### C. Self-Payment & Min-Transaction Debt Simplification
For every member $m$:
$$\text{Net Balance}(m) = \text{Total Paid}(m) - \text{Total Consumed}(m)$$
- If Aman pays ₹9,000 and his own share is ₹3,000, his `Total Paid = 9000` and `Total Consumed = 3000`, yielding `Net Balance = +6000` ("Gets back ₹6,000"). He never owes money to himself.
- `simplifyDebts()` partitions members into **creditors** ($\text{net} > 0$) and **debtors** ($\text{net} < 0$), sorts both descending by magnitude, and greedily matches the largest debtor to the largest creditor via two pointers until every balance reaches `0`. This eliminates circular debts ($A \rightarrow B \rightarrow C \rightarrow A$) and minimizes total payment transfers.

---

## 5. Extra Features Implemented

1. **Interactive Leaflet / OpenStreetMap Route Map:** Plots every stop in sequence with numbered origin/stop/destination markers, color-coded polylines by travel mode, Nominatim geocoding (plus instant coordinate cache), and Haversine distance + estimated travel duration badges.
2. **One-Click Live Demo Trip ("Rajasthan Trip") & Reset:** Pre-loads `Delhi → Jaipur → Ajmer → Pushkar → Udaipur` with Aman (Admin), Riya, Karan, and Day-4 late joiner Neha, plus realistic upfront hotel, dinner, and scooter expenses—with a **"Reset Demo Data"** button.
3. **Smart Stop Suggestions (Graceful Fallback):** Per-stop **"Suggest Local Highlights & Food"** button using `GEMINI_API_KEY` or `OPENAI_API_KEY` when configured, falling back gracefully to curated local highlights, food, and travel tips when no key is set.
4. **One-Click Exports & Sharing:** Export full expense ledger to **CSV**, copy a formatted **WhatsApp Settlement Summary**, and print-ready settlement layout.
5. **Single-Browser Multi-User Switcher:** Switch active member perspective (`Acting as: Aman / Neha`) on the workspace header or test in multiple browser tabs with live real-time sync.

---

## 6. Edge-Case Verification Matrix

| Scenario | Implementation & Expected Behaviour |
|---|---|
| **Person joins mid-trip** | Excluded by default from expenses dated before `joined_at` with clear badge; Admin can override manually. |
| **Person leaves early** | Excluded by default from expenses dated after `left_at`; historical expenses before exit remain intact. |
| **Subset split (e.g. 2 of 4)** | Unchecked members receive no `expense_splits` row; only selected members' balances change. |
| **Same person pays & participates** | `Net Balance = Paid - Consumed` cancels self-share cleanly; never owes themselves. |
| **Uneven division (₹100 / 3)** | Remainder paise/cents distributed deterministically (`₹33.34 + ₹33.33 + ₹33.33 = ₹100.00`). |
| **Circular debts ($A \to B \to C \to A$)** | Greedy min-cash-flow simplification reduces circular loops to minimal net transfers. |
| **Concurrent edits** | Supabase PostgreSQL advisory locks + atomic RPCs (`pg_advisory_xact_lock`) / local async mutex queue prevent race conditions. |
| **Mid-route stop insertion** | Float midpoint `stop_order` + atomic reindexing preserves order and updates travel mode connectors for all users. |
| **Travel mode change** | Immediately persisted per segment and reflected on both the itinerary timeline and Leaflet map polylines. |

---

## 7. Running Tests

```bash
npm test
npm run build
```
