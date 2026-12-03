# Warehouse Core Operations (WCO) — Design

Date: 2026-12-03 · Status: Approved · Project: `warehouse-core-operations` (`wco`) · Package scope: `@wco/*`

## 1. Intent and why
A portfolio project that proves strong full-stack engineering through a real, firsthand problem. The author worked in logistics from order picker up to managing ~30 warehouse staff and drivers. Pains lived firsthand:
- 1C made inventory hard; a WMS helped, but its UI was clunky, unintuitive, settings-heavy, and slow (searches lagged even on a local network).
- People are the bottleneck. Performance was visible only by walking the floor or reading "dry" stats (picks/moves/receipts per day/week/month). Public rankings caused workers to constantly compare and gossip.

Product: a fast, simple, web-based WMS for small/mid warehouses (5–50 staff) and online sellers with their own stock, where every action is a task tied to a person, and managers get actionable, role-filtered performance data.

Portfolio success = a live demo a reviewer can open, sign in as any role, scan/pick/pack, and watch the dashboard update live; plus a README with published performance benchmarks, architecture docs, and CI badges.

## 2. Goals
- Standalone WMS core: catalog, warehouses/zones/locations, receiving, transfers, picking, packing, consolidation, stock counts, write-offs.
- Stock is a ledger: on-hand quantities derived from immutable stock movements; every number traceable (who, when, why).
- Instant search at scale with published, reproducible benchmarks.
- One Next.js web app with two modes: Floor mode (phone, task-focused, scanning, installable PWA, offline queue) and Desk mode (dense tables, dashboards, settings). Desk mode is fully responsive: Manager and Administrator can conveniently view all the same information on a phone as on a PC.
- Permission-based access enforced server-side: preset roles plus custom roles built from permissions; a member may hold multiple roles (union of permissions).
- Performance analytics: Manager/Administrator see everything measurable; workers see only safe personal metrics.
- Multi-tenant SaaS with Free and Pro plans, subscriptions via Paddle Sandbox (no real money).
- Token-based design system (tokens, not mockups) used everywhere; light theme only.
- UI in Ukrainian and English from day one.
- Built to be extended after the MVP without breaking (see section 8).

## 3. Non-goals (v1)
Gamification/leaderboards, carriers/driver routes/delivery tracking, printable barcode/QR labels, cross-warehouse transfers, expiry dates/lots, accounting/invoices, 1C/marketplace integrations, CRM screens, platform super-admin console, native mobile apps, dark theme, email sending of any kind (invites, newsletters), real payments. Several are planned as future features (section 18).

## 4. Anti-goals (failure even if it works)
- Surveillance/punitive feel; workers seeing other workers' numbers or rankings.
- Slow UI or slow search; settings sprawl like the old WMS.
- Any paid service or credit card requirement; any real money flow.
- Artificial keep-alive pinging of free hosts.
- A codebase where adding a field, a role, or an operation requires rewriting existing features.

## 5. Constraints
- Free tiers only, no credit card anywhere (rules out Cloudflare R2, Stripe).
- Author is in Ukraine: Stripe is unsupported there (even for test accounts); do not register under a fake country.
- Neon free: 1 GB storage per project, scale-to-zero (wakes automatically).
- Cloudflare Workers free: 100k requests/day, ~10 ms CPU per request (see Risks).
- Vercel Hobby: non-commercial; acceptable for a portfolio running sandbox payments.
- Follows the author's AI-first roadmap `C:\Users\nazarii\dev\.artifacts\ai_first_project_design_plan.md` (docs-as-code, AGENTS.md, requirements with Given/When/Then, decision log, seed data, CI verification, PR per story).
- Naming: no abbreviations in code, schema, or docs (`quantity`, never `qty`).

## 6. Approaches considered
Product:
- Standalone lightweight WMS — CHOSEN: fully demoable, benchmarks apply to everything.
- Add-on over existing 1C/WMS (tasks + analytics only) — rejected: cannot demo publicly, fake data.

Stack:
- A: Next.js full-stack on Vercel only — rejected: no WebSockets, logic inside frontend.
- B: React+Vite SPA + Hono API on Cloudflare — rejected by author: prefers Next.js.
- C: Go/.NET backend — rejected: double the work, weak free hosting (Render sleeps).
- Next.js + Render backend kept awake via cron-job.org — rejected: free hosts ban keep-alive pingers, Render hour caps, cold starts.
- Next.js everything + Ably realtime — rejected: no API boundary, extra vendor.
- CHOSEN: Next.js frontend on Vercel + separate Hono API on Cloudflare Workers with Durable Objects for realtime. Why: modern Next.js frontend, real API boundary (future integrations), no cold starts, free WebSockets.

Payments: Paddle Sandbox — CHOSEN (free sandbox, no verification, officially pays out to Ukraine, merchant of record handles tax). Rejected: Lemon Squeezy (uncertain future), LiqPay/WayForPay (need FOP to go live, weak subscriptions), Stripe (unsupported in Ukraine).

Photos: Cloudinary free — CHOSEN (no card). Rejected: R2 (card required), Upstash (not file storage).

Database: PostgreSQL on Neon — CHOSEN (auto-wake, branching). Rejected: Supabase (pauses fully after 7 idle days, 500 MB).

## 7. Decided architecture
TypeScript monorepo (pnpm workspaces + Turborepo):
- `apps/web` — Next.js (App Router). Desk and Floor modes, i18n (next-intl, `uk`/`en`), PWA via Serwist, charts via Recharts (shadcn chart wrappers).
- `apps/api` — Hono on Cloudflare Workers. All business logic, versioned REST under `/api/v1/...` with an OpenAPI 3.1 contract generated from zod and docs at `/api/docs`, auth (Better Auth), Paddle webhooks, one Durable Object per warehouse for realtime WebSocket fan-out, Cron Triggers for rollups, storage checks and demo reset.
- `packages/ui` — design system: W3C Design Tokens + shadcn/ui-pattern components (Radix primitives copied in and wired to tokens).
- `packages/db` — Drizzle schema, migrations, seed generator.
- `packages/shared` — zod schemas/types shared by web and api, including the permission registry.
- Postgres: Neon (prod + dev branches). Local dev and CI use Docker Postgres.
- Payments behind an internal `BillingProvider` adapter interface; `PaddleBillingProvider` is the only implementation in v1.
- Photos: Cloudinary (signed uploads issued by the API).
- Cross-origin auth: the browser talks to the API through Next.js rewrites (`/api/*` → Worker) so session cookies are first-party. WebSockets connect directly to the Worker using a short-lived single-use ticket issued by the API.

## 8. Extensibility principles (how the MVP stays easy to extend)
- **Permissions, not role names.** Every API endpoint and UI action checks a permission key (e.g. `stock.transfer`, `orders.pick`, `staff.manage`) from one registry in `packages/shared`. Roles are just data: named sets of permissions. Adding a role, or a new action for an existing role, never touches business code.
- **Modular monolith by domain.** The API is split into modules (workspace and staff, billing, catalog, locations, inventory ledger, receiving, fulfillment (picking, packing, consolidation), counts and write-offs, analytics). Each module owns its routes, services, and tables. Modules call each other only through services and domain events, never through each other's tables.
- **Domain events.** Core actions emit events (`task.completed`, `stock.moved`, `order.packed`, …) recorded in an outbox table. Analytics, realtime updates, and future features subscribe to events instead of being wired into core flows.
- **The ledger absorbs new operations.** A new operation (e.g. "clear a bin") is a new movement type, a permission, and a UI action; the schema and existing flows stay unchanged.
- **Item data is designed to grow.** Core item fields are typed columns, plus `specifications` (key/value JSON) for free-form data. Future additions like custom item fields or expiry dates/lots arrive as additive migrations; the stock level key (item + location) is designed to extend to item + location + lot.
- **Additive changes only.** Migrations are additive and reversible; the API is versioned (`/v1`); plan-gated features go through one entitlement registry.
- **Tests as a safety net.** Unit, integration and E2E suites (section 15) catch regressions when extending.

## 9. Domain model and scoping
**Scoping:**
- **Organization-wide (`organization_id`):** `Organization`, `Member` (name, hire date, roles, optional warehouse filter: empty = all warehouses), `Role` (preset or custom, list of permission keys), `Item`, `ItemBarcode`, `Customer`, `Subscription`, `WebhookEvent`, `AuditLog`, `DomainEvent` (outbox).
- **Warehouse-scoped (`organization_id` + `warehouse_id`):** `Warehouse`, `Zone`, `Location`, `StockMovement`, `StockLevel`, `Receipt`, `Order`, `Package`, `Task` + `TaskLine`, `Discrepancy`, `WriteOffRequest`, `CountSession`, `Shift`, daily analytics rollups, warehouse settings (pick limits, anomaly thresholds).
- Multiple warehouses (Pro): each warehouse operates independently using the shared catalog. Each order is fulfilled from one warehouse; transfers stay within one warehouse in v1.
- Tenant isolation and warehouse access are enforced in the API data-access layer on every query.

**Entity notes:**
- `Item`: SKU, name, description, price, specifications (key/value JSON), width, height, length (millimetres, minimum 0.01 mm each), weight (grams, minimum 0.01 g), status (`Draft` / `Active` / `Archived`), photos. Volume is derived from the three dimensions.
- `ItemBarcode`: many per item, unique per organization.
- `Customer` (minimal): name, phone, address, optional external code. Used by orders and the consolidation rule. No CRM screens in v1.
- `Zone` types: `receiving`, `labeling`, `storage`, `packing`, `consolidation`.
- `Location`: code (also its barcode), zone, kind (`bin`, `drop` (packing drop-off point), `container` (tote)), optional maximum weight and volume, status (`Active` / `Blocked` / `Inactive`). Blocked locations are excluded from picking and put-away. A location with stock or history can't be deleted, only deactivated. Each warehouse auto-provisions a default receiving location.
- `StockMovement`: immutable ledger (item, from location, to location, quantity, type, actor, task, reason, created at).
- `StockLevel`: transactional projection per (item, location) with `on_hand_quantity` (always equals the sum of movements) and `reserved_quantity` (held by pick allocations and pending write-offs). `available_quantity = on_hand_quantity - reserved_quantity`, never negative.
- `Receipt`: expected inbound with lines (expected quantity vs counted quantity, discrepancies).
- `Order`: one customer contract/order; customer, recipient details, lines, status (`Draft` / `Released` / `Picking` / `Packing` / `On Hold (Discrepancy)` / `Consolidated` / `Shipped` / `Cancelled`).
- `Package`: a parcel created during packing; belongs to one order; has lines (item, quantity) and a consolidation location.
- `Task` and `TaskLine`: type (`receive`, `transfer`, `pick`, `pack`, `count`), status, optional assignee, tote (pick tasks), created/started/completed timestamps.
- `Discrepancy`: `defect` / `shortage` / `overage` / `wrong_item`, linked to task, task line, and the responsible actor when known.
- `WriteOffRequest`: `pending` / `approved` / `rejected`; item, location, quantity, reason.
- `CountSession`: expected vs counted quantity per location.
- `Shift`: worker start/end.

**Item Draft rule:**
- An item missing any operational field (barcode, width/height/length, weight, photo) stays `Draft` and shows a "missing: …" badge; when all are present it becomes `Active` automatically.
- `Draft` items can be on a receipt, received, and put away, so intake is never blocked. They are blocked from orders and picking until `Active`.
- Quantity is never a typed field; manual corrections are `adjustment` movements with a reason.

## 10. Roles and permissions
Roles are named permission sets (section 8). Six presets ship with every organization; they are read-only but can be cloned. The Manager can create **custom roles** by ticking permissions from the registry, up to full access (Pro feature). A member can hold several roles; permissions are the union. The organization must always keep at least one Manager.

Preset matrix:
| Action | Manager | Administrator | Receiver | Picker | Packer | Labeler |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Create staff members, assign roles, create/edit custom roles | ✓ | | | | | |
| Billing, organization settings | ✓ | | | | | |
| Warehouses, zones, locations, totes, warehouse settings | ✓ | ✓ | | | | |
| Create/edit items (name, description, price, specifications) | ✓ | ✓ | | | | |
| Upload photos, add barcodes, enter dimensions/weight | ✓ | ✓ | ✓ | | | |
| Receive goods (Receiving zone access) | ✓ | ✓ | ✓ | | | |
| Transfers | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Stock counts | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Request write-off | ✓ | ✓ | ✓ | ✓ | | |
| Pick orders (flag shortage/defect while picking) | ✓ | ✓ | | ✓ | | |
| Pack orders (flag shortage/defect while packing) | ✓ | ✓ | | | ✓ | |
| Flag shortage/defect during receiving | ✓ | ✓ | ✓ | | | |
| Orders, customers, receipts, approvals (write-offs, count differences, pack overrides), mark shipped | ✓ | ✓ | | | | |
| All analytics (every worker) | ✓ | ✓ | | | | |
| Own safe metrics | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
Notes: The Manager is the top role. The Administrator can do everything except creating staff members, granting roles/permissions, and billing. The Picker has no access to receiving; they only flag shortages/defects from the picking flow. The Labeler only does transfers and stock counts.

**Adding a staff member (no email):** the Manager creates the member (name, roles, hire date, optional warehouse filter) and chooses one of:
- a one-time QR code + copyable link shown on screen; the worker opens it on their phone and links their Google account; or
- a username + one-time temporary password shown once on screen; the worker must change it on first sign-in.

## 11. Workflows (Floor mode)
**General scanning rules:**
- Every step is confirmed by scanning (camera or handheld scanner); quantities are typed.
- **Smart line switching:** in a multi-line task (picking, receiving, packing), if the active line shows item `111` and the worker scans item `222` that is also in the task, the active line switches to `222`. Scanning an item that isn't in the task shows a clear "not in this task" error.
- Shortage and defect options are available wherever a quantity is entered.

**Transfer (any role with the permission):** open Transfer → scan source bin → scan item → enter quantity → confirm → scan destination bin → confirm. Writes one `transfer` movement.

**Receiving (Receiver):** take a receipt task → scan item → add barcode if missing → enter width/height/length and weight if missing (photo optional at this step) → enter quantity → flag defect/shortage if needed → confirm (writes `receive` into the receiving location) → scan a storage bin to place it (writes `putaway`). Repeat per line; overages vs the receipt are recorded as discrepancies.

**Picking (Picker):**
- An order is never combined with another order, even from the same customer. When a manager releases an order, the system allocates stock from `storage` zones only (FIFO by earliest receipt, tie-broken by bin code; locked rows, `reserved_quantity` incremented; insufficient stock fails with `INSUFFICIENT_STOCK`).
- Pick task size limits, configurable per warehouse (defaults: max 15 units, max 10 kg, max 0.5 m³). A small order (e.g. 2 units) is picked as-is; an order exceeding any limit is split into several pick tasks, each with its own tote.
- Flow: open the task → scan bin → scan item → enter quantity (shortage/defect if mismatch) → scan the tote (only once per task) → confirm → repeat for every line → scan the drop location in the packing zone → submit with confirmation.
- Movements: `pick` (storage bin → tote) per line; on submit, `drop` (tote → drop location) for all contents. A tote must be empty to start a task.

**Packing (Packer):**
- The order's pack task becomes available when all of its pick tasks are submitted.
- Flow: open the task → scan the order's drop location → scan item → enter quantity (shortage/defect available) → create additional packages if needed (e.g. one tote's contents → two parcels) and assign items to packages → confirm → when done, scan the target bin in the consolidation zone.
- Movements: `pack` (drop location → consolidation bin) per package line.
- **Consolidation rule:** a consolidation bin accepts packages only if it is empty or every package already in it belongs to the same customer (the same order, or another order of the same customer awaiting shipment). Otherwise the scan is rejected.
- **Mismatch:** any shortage, extra or wrong item creates a `Discrepancy` linked to the pick task/picker, puts the order `On Hold (Discrepancy)` and blocks consolidation until a corrective re-pick or a Manager/Administrator override (logged in `AuditLog`).

**Shipping:** Manager/Administrator mark an order (or all orders in a consolidation bin) as shipped; writes `ship` (consolidation bin → none).

**Write-off:** request with reason → `reserved_quantity` held → Manager/Administrator approve (writes `write_off`, releases reservation, one transaction) or reject (releases reservation).

**Stock count (any role):** count a location; differences become pending adjustments that Manager/Administrator approve (`adjustment` movements).

**Canonical movement types:** `receive` (none → receiving location), `putaway` and `transfer` (bin → bin), `pick` (bin → tote), `drop` (tote → drop location), `pack` (drop location → consolidation bin), `ship` (consolidation bin → none), `write_off` (location → none), `adjustment` (none ↔ location).

**Task assignment:** tasks sit in an open warehouse queue that Floor workers claim atomically; Manager/Administrator can pre-assign or reassign.

## 12. Warehouse setup (Desk mode)
- Manager/Administrator create warehouses and zones, then locations: one by one, **bulk-generated by pattern** (aisle-rack-level-bin with ranges, e.g. `A-01-01-01` … `A-10-05-04`), or imported by CSV.
- Locations can be blocked (e.g. damaged rack) or deactivated; totes are registered as `container` locations.
- Location codes double as barcodes (labels are printed outside the app in v1).
- Warehouse settings: pick task limits, anomaly thresholds.

## 13. Performance analytics
- **Tracked (everything computable):** per worker, per day and per task: tasks by type, lines, units, SKUs, bins visited, weight handled, volume handled, seconds per line and per task, idle gaps within a shift, discrepancies caused (pack mismatches on their picks, count differences), shift duration.
- **Manager/Administrator:** see all of it for everyone, with trends, a date range picker, click-through to the underlying tasks, and anomaly flags.
- **Workers see only safe metrics:** bins visited, units, weight, SKUs, for any date range chosen on a calendar from their hire date. No speed, error rates, comparisons or rankings.
- Shifts: worker taps Start/End shift; idle detection only within shifts.
- Timing uses client action timestamps clamped to the active shift and server sync window (offline-safe).
- Anomaly flags (defaults, configurable per warehouse): no completed task in 25 minutes during a shift; error rate ≥ 2× the worker's 4-week average.
- History depth is limited by plan (section 16).
- Daily rollup table updated on task completion via domain events, plus a nightly reconcile; live updates via the warehouse Durable Object.

## 14. UI modes, design system, i18n
- **Floor mode:** one task per screen, large one-hand controls. Scanning via native `BarcodeDetector` with a `zxing-wasm` polyfill (iOS Safari) and handheld HID scanners (keyboard input). Installable PWA.
- **Offline:** the loaded task's confirm actions queue in IndexedDB with client-generated idempotency keys and sync on reconnect. Starting new tasks requires a connection. The server never forces negative stock; on conflict the UI offers only safe choices: adjust to the available quantity with a shortage discrepancy, flag for manager review, or discard the stale action.
- **PWA caching (Serwist):** cache the app shell and assets; network-first for live data; IndexedDB queue for offline confirmations.
- **Desk mode:** dense tables with keyset pagination, instant search, dashboards, settings, billing. Fully responsive: on phones tables become cards, so Manager/Administrator see everything.
- **Design system:** W3C Design Tokens JSON in `packages/ui`, built with Style Dictionary into CSS variables used by a Tailwind v4 theme; **light theme only**; components follow the shadcn/ui copy-in pattern on Radix primitives, styled strictly by tokens. Visual direction (palette, type, motion) comes later from the author's references (screenshots/GIFs) before any UI is built.
- **i18n:** `uk` and `en`; per-user language preference; the API returns error codes, the frontend translates. User data (item names) is not translated.

## 15. Quality and process
- Vitest (unit); API integration tests against Docker Postgres; Playwright E2E for key flows per role on desktop and mobile viewports; ESLint + TypeScript strict; Dependabot.
- GitHub Actions: 4 jobs: `lint + typecheck`, `unit + integration`, `e2e`, `benchmark` (10M rows; on demand and weekly so PRs stay fast).
- Naming: `snake_case` in PostgreSQL, `camelCase` in TypeScript via Drizzle, full words everywhere.
- Phase 0 docs per the roadmap (`AGENTS.md`, `docs/requirements.md` with Given/When/Then, `docs/glossary.md`, `docs/architecture/*` with `decisions.md`, `docs/features/*`).
- Deterministic synthetic seed data (`db:seed`) with Ukrainian and English item names.

## 16. Auth, plans, billing, demo, storage
- **Auth:** Better Auth with **Google OAuth** and **username + password** (Workers-compatible WebCrypto `PBKDF2-SHA256`, tuned under the 10 ms CPU limit and verified in the Day-0 skeleton). The organization owner signs up with Google or username/password and becomes its Manager. No emails are sent, ever. Staff onboarding is described in section 10.
- **Plans** (adjustable): Free = 1 warehouse, up to 3 members, preset roles only, 90 days of analytics history. Pro (sandbox price $19/month) = multiple warehouses, up to 50 members, custom roles, unlimited analytics history, CSV export.
- **Paddle Sandbox:** checkout, subscription webhooks (signature-verified, idempotent via `WebhookEvent`), customer portal; plan limits enforced via the entitlement registry.
- **Public demo:** one shared seeded demo organization with one-click "Try as Manager / Administrator / Receiver / Picker / Packer / Labeler"; reset nightly. Guardrails block destructive changes to the six seeded demo accounts and their roles.
- **Storage guard:** a Cron Trigger checks database size against the 1 GB budget. At ≥ 90% it automatically deletes technical leftovers (expired sessions and tickets, processed webhook events and idempotency records older than 30 days, published outbox events), then resets the demo organization to its seed, and logs the cleanup. It never deletes real tenants' ledger or business data.

## 17. MVP user stories
1. **Catalog and warehouse setup:** items (fields, dimensions, weight, specifications, photos, barcodes, Draft status), CSV import (parsed client-side, sent in batches), instant search; warehouses, zones, locations (bulk pattern, CSV, block/deactivate), totes.
2. **Receiving:** receipts with expected lines; scan, barcode, dimensions/weight, quantity, defects/shortages/overages, put-away to storage.
3. **Transfers, counts, write-offs:** transfer flow for all roles, stock counts by all roles with approved adjustments, write-offs with approval, full movement history.
4. **Orders and fulfillment:** customers and orders, storage-only FIFO allocation, split pick tasks with totes and smart line switching, packing with multiple packages, consolidation by customer, mismatch hold/override, mark shipped.
5. **Analytics:** full metrics for Manager/Administrator with date ranges, trends, click-through, anomaly flags, live updates; safe personal metrics for workers from hire date.
6. **Workspace:** sign-up (Google or username/password), staff onboarding via QR/link or one-time password, preset and custom roles, UA/EN, Free → Pro via Paddle Sandbox.

## 18. Future features (`docs/features/`)
Gamification (opt-in, private-first, fair scoring) · Expiry dates and lots · Custom item fields · "Clear a bin" operation · Printable barcode/QR labels (PDF/ZPL) · Cross-warehouse transfers (in-transit state) · Carrier shipping and driver routes · Platform super-admin console · Customer directory (light CRM) · Marketplace/shop integrations via the public API.

## 19. Risks
- Workers free CPU limit (~10 ms/request): verify the PBKDF2 cost and Better Auth round-trip in the Day-0 skeleton; batch imports client-side.
- Neon from Workers: transactions require the Neon serverless driver's WebSocket pool or Hyperdrive; verify with the ledger write path early.
- Neon 1 GB: small demo data (~200k movements), nightly demo reset, automatic storage guard at 90%.

## 20. Approved technical decisions (formerly "left to the builder")
- UI primitives: shadcn/ui copy-in pattern on Radix, styled only by tokens, light theme.
- Charts: Recharts via shadcn chart wrappers.
- Naming: `snake_case` in DB, `camelCase` in TypeScript, no abbreviations.
- API: versioned REST `/api/v1/...`, OpenAPI 3.1 generated from zod, docs at `/api/docs`.
- CI: 4 GitHub Actions jobs (lint+typecheck, unit+integration, e2e desktop+mobile, benchmark on demand/weekly).
- PWA: Serwist with cached shell, network-first data, IndexedDB offline queue.
- Still the builder's call: component build order, test fixture structure, internal file layout within modules.
