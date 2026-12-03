# Data Model (`packages/db`)

## Naming & Mapping Conventions

- PostgreSQL uses `snake_case` table and column names with full words (`on_hand_quantity`, `reserved_quantity`, `description`, `width_millimeters`).
- TypeScript / Drizzle ORM maps columns to `camelCase` (`onHandQuantity`, `reservedQuantity`, `description`, `widthMillimeters`).
- Full words are mandatory in all schemas, migrations, and types (`quantity`, never `qty`; `description`, never `desc`).

## Tenant & Warehouse Scoping

- **Organization-wide (`organization_id`):** `organizations`, `members`, `roles`, `member_roles`, `items`, `item_barcodes`, `customers`, `subscriptions`, `webhook_events`, `audit_logs`, `domain_events`.
- **Warehouse-scoped (`organization_id` + `warehouse_id`):** `warehouses`, `zones`, `locations`, `stock_movements`, `stock_levels`, `receipts`, `receipt_lines`, `orders`, `order_lines`, `packages`, `package_lines`, `tasks`, `task_lines`, `discrepancies`, `write_off_requests`, `count_sessions`, `count_lines`, `shifts`, `daily_analytics_rollups`, `warehouse_settings`.
- Every repository/data-access query enforces `organization_id` (and `warehouse_id` where applicable) at the query boundary.

## Core Invariants & Database Constraints

- **Catalog (`items`, `item_barcodes`):**
  - `width_millimeters`, `height_millimeters`, `length_millimeters` enforce `CHECK (... >= 0.01)` when present; `weight_grams` enforces `CHECK (weight_grams >= 0.01)` when present.
  - `status` (`Draft` | `Active` | `Archived`) automatically evaluates to `Active` only when barcode, dimensions, weight, and photo are all populated.
  - GIN `pg_trgm` indexes on `items.sku`, `items.name`, and `locations.code` enable sub-50 ms instant search at scale.
- **Locations (`locations`):**
  - Unique `(warehouse_id, code)`. Kinds: `bin`, `drop`, `container`. Status: `Active`, `Blocked`, `Inactive`.
  - Locations referenced by `stock_levels` (`on_hand_quantity > 0`) or `stock_movements` cannot be hard-deleted.
- **Immutable Ledger & Projection (`stock_movements`, `stock_levels`):**
  - `stock_movements` is insert-only with positive integer `quantity` (`CHECK (quantity > 0)`) and canonical movement types (`receive`, `putaway`, `transfer`, `pick`, `drop`, `pack`, `ship`, `write_off`, `adjustment`).
  - `stock_levels` is keyed by `(item_id, location_id)` (extensible to `(item_id, location_id, lot_id)` post-MVP) and updated inside the same database transaction as `stock_movements`.
  - Database constraints enforce `on_hand_quantity >= 0`, `reserved_quantity >= 0`, and `reserved_quantity <= on_hand_quantity`.
- **Fulfillment & Consolidation:**
  - Order release allocates only from locations in `storage` zones with status `Active`, using row locks (`SELECT ... FOR UPDATE`) ordered by earliest receipt FIFO and `locations.code` tie-breaker.
  - `packages` bind to a single `order_id` and `consolidation_location_id`; consolidation enforces single-customer homogeneity per bin.
- **Reliability & Outbox:**
  - `webhook_events` stores external event IDs with a unique constraint for idempotent Paddle webhook processing.
  - `domain_events` records outbox events atomically with business state changes for analytics rollups and Durable Object broadcasts.

## Migrations & Deterministic Seed

- All schema changes use additive, reversible Drizzle SQL migrations.
- `packages/db` provides `seedDatabase` consuming `data/seed.json` idempotently (`db:seed`) and a clean reset script (`db:reset`) for disposable dev and CI PostgreSQL instances.
