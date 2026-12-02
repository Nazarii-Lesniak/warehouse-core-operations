# Warehouse Ops — Design (working name; project folder `temporary-template` until renamed)

Date: 2026-12-02 · Status: Draft for approval

## 1. Intent and why
A portfolio project that proves strong full-stack engineering through a real, firsthand problem. The author worked in logistics from order picker up to managing ~30 warehouse staff and drivers. Pains lived firsthand:
- 1C made inventory hard; a WMS helped, but its UI was clunky, unintuitive, settings-heavy, and slow (searches lagged even on a local network).
- People are the bottleneck. Performance was visible only by walking the floor or reading "dry" stats (picks/moves/receipts per day/week/month). Public rankings caused workers to constantly compare and gossip.

Product: a fast, simple, web-based WMS for small/mid warehouses (5–50 staff) and online sellers with their own stock, where every action is a task tied to a person, and managers get actionable, role-filtered performance data.

Portfolio success = a live demo a reviewer can open, sign in as any role, scan/pick/pack, and watch the manager dashboard update live; plus a README with published performance benchmarks, architecture docs, and CI badges.

## 2. Goals
- Standalone WMS core: catalog, locations/zones, receiving, put-away, transfers, picking, packing, stock counts, write-offs.
- Stock is a ledger: quantities derived from immutable stock movements; every number traceable (who, when, why).
- Instant search at scale with published, reproducible benchmarks.
- Two UI modes in one Next.js web app: Floor mode (phone, task-focused, scanning, installable PWA, offline queue) and Desk mode (PC, dense tables, dashboards, settings).
- Role-based permissions enforced server-side; a user may hold multiple roles (union of permissions).
- Performance dashboard: managers see everyone; workers see only their own numbers vs their own history.
- Multi-tenant SaaS with Free and Pro plans, subscriptions via Paddle Sandbox (no real money).
- Token-based design system (tokens, not mockups) used everywhere.
- UI in Ukrainian and English from day one.

## 3. Non-goals (v1)
Gamification/leaderboards (future), carriers/driver routes/delivery tracking (future), accounting/invoices, 1C/marketplace integrations (future), CRM, platform super-admin console (future), native mobile apps, real payments.

## 4. Anti-goals (failure even if it works)
- Surveillance/punitive feel; workers seeing other workers' numbers or rankings.
- Slow UI or slow search; settings sprawl like the old WMS.
- Any paid service or credit card requirement; any real money flow.
- Artificial keep-alive pinging of free hosts.

## 5. Constraints
- Free tiers only, no credit card anywhere (rules out Cloudflare R2, Stripe).
- Author is in Ukraine: Stripe is unsupported there (even for test accounts); do not register under a fake country.
- Neon free: 1 GB storage per project, scale-to-zero (wakes automatically).
- Cloudflare Workers free: 100k requests/day, ~10 ms CPU per request (see Risks).
- Vercel Hobby: non-commercial; acceptable for a portfolio running sandbox payments.
- Follows the author's AI-first roadmap `C:\Users\nazarii\dev\.artifacts\ai_first_project_design_plan.md` (docs-as-code, AGENTS.md, requirements with Given/When/Then, decision log, seed data, CI verification, PR per story).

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
- `apps/web` — Next.js (App Router). Desk and Floor modes, i18n (next-intl, `uk`/`en`), PWA via Serwist, charts.
- `apps/api` — Hono on Cloudflare Workers. All business logic, OpenAPI contract (zod-based), auth (Better Auth with organization plugin), Paddle webhooks, Durable Object per warehouse for realtime WebSocket fan-out, Cron Triggers for rollups and demo reset.
- `packages/ui` — design system: tokens + components.
- `packages/db` — Drizzle schema, migrations, seed generator.
- `packages/shared` — zod schemas/types shared by web and api (incl. permission definitions).
- Postgres: Neon (prod + dev branches). Local dev and CI may use Docker Postgres.
- Payments behind an internal `BillingProvider` adapter interface; `PaddleBillingProvider` is the only implementation in v1.
- Photos: Cloudinary (signed uploads issued by API).

Cross-origin auth (planner decision): browser talks to the API through Next.js rewrites (`/api/*` → Worker) so session cookies are first-party. WebSockets connect directly to the Worker using a short-lived single-use ticket issued by the API.

## 8. Domain model (core entities)
Organization (tenant) · Member (user in org, `roles[]`) · Warehouse · Zone (type: receiving, labeling, storage, packing, shipping) · Location (bin code, belongs to zone) · Item (SKU, name, description, price, specs as key/value JSON, dimensions, weight, status Draft/Active/Archived, photos) · ItemBarcode (many per item, unique per org) · StockMovement (immutable ledger: item, from/to location, qty, type, actor, task, reason, timestamp) · StockLevel (projection per item+location, updated in the same DB transaction as movements) · Receipt (expected inbound with lines: expected vs counted, discrepancies) · Order (recipient name, address, phone; lines; status) · Task (type receive/putaway/transfer/pick/pack/count; status; assignee; created/started/completed timestamps) · Discrepancy (defect/shortage/overage flag) · WriteOffRequest (pending/approved/rejected) · CountSession (expected vs counted per location) · Shift (worker start/end) · Subscription (provider ids, plan, status) · WebhookEvent (idempotency) · AuditLog (non-stock admin actions: roles, settings).
All tenant data carries `organization_id`; tenant isolation enforced in the API data-access layer on every query.

Item status rule: an item with missing required-for-operations fields (barcode, weight, dimensions, photo) stays Draft and shows a "missing: …" badge. Quantity is never a typed field; manual corrections are Adjustments with a reason.

## 9. Roles and permissions (server-enforced; multiple roles = union)
| Action | Admin | Manager | Receiver | Picker | Packer | Labeler |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| Create/edit items (name, desc, price, specs, photos) | ✓ | ✓ | | | | |
| Add barcodes to items | ✓ | ✓ | ✓ | | | |
| Enter dimensions/weight | ✓ | ✓ | ✓ | | | |
| Receive: count, defects/shortages/overages | ✓ | ✓ | ✓ | ✓ | | |
| Move stock (transfers) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Request write-off | ✓ | ✓ | ✓ | ✓ | | |
| Approve write-offs and count differences | ✓ | ✓ | | | | |
| Flag shortage/defect | ✓ | ✓ | ✓ | ✓ | ✓ | |
| Stock counts (inventory) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Pick orders | ✓ | ✓ | | ✓ | | |
| Pack orders (scan-verify) | ✓ | ✓ | | | ✓ | |
| Orders, receipts, adjustments, all analytics | ✓ | ✓ | | | | |
| Users, roles, access, billing, org settings | ✓ | | | | | |
Note: Picker can do Receiver work except changing product parameters (so no barcodes/dimensions). Labeler only moves goods (and counts).

## 10. Workflows
Zones flow: Receiving → (Labeling) → Storage/Picking → Packing → Shipping.
- Receiving: manager creates a Receipt (manual or CSV) with expected lines; receiver scans/counts, marks defects/shortages/overages, enters dimensions/weight, adds barcodes, then moves goods to labeling or storage.
- Put-away/transfer: scan source → item → destination; each move is a movement.
- Picking: manager creates/imports an Order → system creates pick task(s) → picker follows "go to location X, pick N of item Y", confirms by scan.
- Packing: packer scans every item to verify the order; mismatches create a Discrepancy attributed to the pick task; order marked Shipped (recipient details only).
- Write-off: worker requests with reason → stock reserved/flagged → manager approves (movement created) or rejects.
- Stock count: anyone counts a location; differences become pending adjustments approved by manager.

## 11. Performance analytics
- Metrics per user per day: tasks by type, lines and units handled, average seconds per line, error rate (pack-verify mismatches on their picks, count discrepancies), idle gaps within a shift.
- Shift: worker taps Start/End shift in Floor mode; idle detection only within shifts.
- Anomaly flags (defaults, configurable by Admin): no completed task in 25 minutes during a shift; error rate ≥ 2× the user's 4-week average.
- Visibility: workers see only their own numbers vs their own 30-day average; managers/admins see everyone with trends and click-through to underlying tasks. No rankings anywhere in v1.
- Daily rollup table maintained by API on task completion plus a nightly Cron Trigger reconcile.
- Live updates (task completed, anomalies) pushed via the warehouse Durable Object.

## 12. UI modes, design system, i18n
- Floor mode: one task per screen, large one-hand controls, scan confirm. Scanning via native BarcodeDetector with a zxing-wasm polyfill (iOS Safari lacks BarcodeDetector) and HID handheld scanners (keyboard input). Installable PWA. Offline: the currently loaded task's confirm actions queue in IndexedDB with client-generated idempotency keys and sync on reconnect; server rejects conflicting actions and the UI shows a resolution prompt. Starting new tasks requires a connection.
- Desk mode: dense tables with keyset pagination, instant search, dashboards, settings, billing. Responsive; on phones mainly for viewing.
- Design system: tokens (W3C Design Tokens JSON) in `packages/ui`, built with Style Dictionary into CSS variables consumed by a Tailwind v4 theme; light + dark themes; owned components on Radix primitives (shadcn-style). Visual direction (palette, type, motion) is defined later from the author's references (screenshots/GIFs) before any UI is built.
- i18n: `uk` and `en`; user-level language preference; API returns error codes, the frontend translates. User data (item names) is not translated.

## 13. Search and performance
- Postgres full-text search plus `pg_trgm` fuzzy matching on SKU, name, barcode; exact barcode lookups by unique index.
- Targets (server-side DB time, p95): item search < 50 ms on 1M items; stock lookup by item < 10 ms; movement history page < 50 ms on 10M movements (keyset pagination).
- Benchmarks run in GitHub Actions against a temporary Postgres seeded with 10M movements; results published to README. Live demo DB stays small (~200k movements) to fit Neon's 1 GB.

## 14. Plans, billing, demo
- Free: 1 warehouse, up to 3 members, 30 days of analytics history. Pro (sandbox price $19/month): multiple warehouses, up to 50 members, full analytics history, CSV export. (Planner's call; adjustable.)
- Paddle Sandbox: checkout, subscription webhooks (signature-verified, idempotent via WebhookEvent), customer portal; plan limits enforced in the API.
- Public demo: one-click "Try as Admin / Manager / Receiver / Picker / Packer / Labeler" accounts on a seeded demo org; demo org reset nightly by Cron Trigger.
- Invitations: copyable invite link; email sending via Resend free tier is optional.

## 15. Quality and process
Vitest (unit), API integration tests against Postgres, Playwright E2E (key flows per role), ESLint + TypeScript strict, GitHub Actions CI (lint, typecheck, test, e2e, benchmark job), Dependabot. Phase 0 docs per the roadmap (AGENTS.md, docs/requirements.md with Given/When/Then, glossary, docs/architecture/* with decisions.md, docs/features/*). Deterministic synthetic seed data (`db:seed`) with Ukrainian and English item names.

## 16. MVP user stories
1. Catalog: managers manage items (fields, specs, photos, barcodes, Draft status), locations/zones, CSV import (parsed client-side, sent in batches); instant search.
2. Receiving: receipts with expected lines; count, defects/shortages/overages, dimensions/weight, barcodes; route to labeling or storage.
3. Moves, write-offs, counts: transfers by any role, write-off requests with approval, stock counts by any role with approved adjustments, full movement history.
4. Orders: picking tasks, scan-verified packing, shipped with recipient details.
5. Performance dashboard: role-filtered stats, trends, click-through, anomaly flags, live updates.
6. Workspace: sign-up creating an org, invites with multiple roles, UA/EN, Free → Pro via Paddle Sandbox.

## 17. Future features (docs/features/)
Gamification (opt-in, private-first, fair scoring weighted by task difficulty and errors) · Carrier shipping and driver routes · Platform super-admin console · Recipients/customers directory (light CRM) · Marketplace/shop integrations via the public API.

## 18. Risks
- Workers free CPU limit (~10 ms/request): password hashing (Better Auth) and large writes may exceed it. Mitigate with OAuth/magic-link sign-in or a Workers-compatible hashing configuration; batch imports client-side. Verify early in the Day-0 skeleton.
- Neon from Workers: transactions require the Neon serverless driver's WebSocket Pool or Hyperdrive; verify with the ledger write path early.
- Neon 1 GB: keep demo data small; prune demo org nightly.

## 19. Left to the builder
Chart library, exact Drizzle table/column naming, component inventory order, API route naming, test fixture structure, CI job layout, PWA caching strategy details.
