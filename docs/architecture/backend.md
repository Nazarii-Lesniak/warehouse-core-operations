# Backend Architecture (`apps/api`)

## Runtime & API Contract

- **Framework:** Hono running on Cloudflare Workers (`apps/api`), versioned under `/api/v1/...`.
- **Contract & Docs:** `@hono/zod-openapi` generates the OpenAPI 3.1 specification from shared zod schemas in `packages/shared`, with Scalar interactive docs served at `/api/docs`.
- **Error Handling:** Endpoints return structured machine-readable error codes (`INSUFFICIENT_STOCK`, `FORBIDDEN`, `CONSOLIDATION_CUSTOMER_MISMATCH`, etc.); `apps/web` handles localization.

## Modular Monolith Domains

`apps/api` is organized into isolated domain modules:

1. `workspace` — Organizations, members, QR/link & one-time password onboarding, preset/custom roles, public demo guardrails.
2. `billing` — Plan entitlements (`Free`, `Pro`) and `BillingProvider` interface (`PaddleBillingProvider` implementation + idempotent `WebhookEvent` handler).
3. `catalog` — Items (`Draft` / `Active` / `Archived`), barcodes, `pg_trgm` instant search, Cloudinary signed upload issuance.
4. `locations` — Warehouses, zones, locations (`bin`, `drop`, `container`), bulk pattern generation, block/deactivate guards.
5. `inventory` — Transactional ledger service writing `StockMovement` + updating `StockLevel` atomically.
6. `receiving` — Inbound receipts, receiving tasks, discrepancy logging, put-away.
7. `fulfillment` — Orders, storage-only FIFO stock allocation with row locks, tote-split pick tasks, packing into `Package` records, customer consolidation validation, discrepancy holds/overrides, shipping.
8. `counts-and-writeoffs` — `CountSession` submissions, `WriteOffRequest` reservations, approval/rejection workflows.
9. `analytics` — Shifts, idle-gap calculation, anomaly flags, daily rollups, role-filtered queries (full vs safe personal metrics).

Modules expose explicit service functions and emit `DomainEvent` records into an outbox table (`task.completed`, `stock.moved`, `order.packed`). Cross-module table reads/writes are forbidden.

## Auth, Tenant Isolation & RBAC

- **Authentication:** Better Auth supporting Google OAuth and username + password. Password hashing uses WebCrypto `PBKDF2-SHA256` tuned to stay well below Cloudflare Workers' ~10 ms CPU request budget. Zero outbound emails are sent.
- **Authorization:** Middleware verifies session, resolves `organization_id` (and optional `warehouse_id` access), computes the union of permission keys from the member's assigned roles, and checks the required permission key from `packages/shared`. Role names are never checked in business logic.
- **Demo Guardrails:** Mutations that delete or demote the seeded demo accounts or alter their preset roles are blocked on the `demo-warehouse` organization.

## Realtime & Scheduled Jobs

- **Durable Object (`WarehouseHub`):** One instance per `warehouse_id` fans out live task, stock, and analytics updates over WebSockets after validating and consuming a single-use ticket issued by `apps/api`.
- **Cron Triggers:**
  - Daily analytics reconciliation rollup.
  - Nightly reset of the `demo-warehouse` organization to `data/seed.json`.
  - **Storage Guard (90% of 1 GB Neon budget):** Deletes only expired sessions/tickets, processed `WebhookEvent` and idempotency records older than 30 days, and published `DomainEvent` outbox rows, then resets the demo organization and logs the cleanup. Real tenants' business and ledger data is never deleted.
