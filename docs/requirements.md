# Functional Requirements (MVP)

## User Stories & Acceptance Criteria

### Story 1: Catalog & Warehouse Setup

**As a** Warehouse Administrator or Manager
**I want** to manage catalog items (including dimensions, weight, barcodes, photos, and CSV import) and configure warehouses, zones, and scannable locations
**So that** inventory can be searched instantly and every physical bin, drop point, and tote is represented accurately.

- **Given** an item lacks any required operational field (barcode, width, height, length, weight, or photo)
  **When** the item is created or updated with partial data
  **Then** its status remains `Draft` with a missing-fields indicator, and it cannot be added to released orders or pick allocations until all operational fields (`>= 0.01` mm dimensions, `>= 0.01` g weight, barcode, photo) are populated and it transitions to `Active`.
  *(Verified by: unit validators, API integration tests, E2E catalog flow)*

- **Given** a Manager or Administrator configures a warehouse with zones (`receiving`, `labeling`, `storage`, `packing`, `consolidation`)
  **When** they create locations individually, via aisle-rack-level-bin pattern generation, or via CSV import, or block/deactivate a location
  **Then** `Blocked` locations are excluded from picking and put-away, locations with existing stock or movement history cannot be deleted (only deactivated), and catalog/location search returns matches via trigram indexing within interactive latency targets.
  *(Verified by: integration constraint tests, E2E warehouse setup flow)*

### Story 2: Inbound Receiving & Put-Away

**As a** Receiver
**I want** to execute inbound receipt tasks in Floor mode by scanning items, capturing missing operational fields, recording defects or shortages, and placing stock into storage bins
**So that** incoming goods enter the ledger immediately without blocking on incomplete catalog metadata.

- **Given** a receipt containing `Active` and `Draft` items and an open receiving task
  **When** the Receiver scans an item, optionally captures missing barcode, dimensions, weight, or photo, enters the counted quantity, and confirms receipt
  **Then** an immutable `receive` `StockMovement` increases `on_hand_quantity` at the warehouse's default receiving location, and any shortage or overage against expected quantity records a `Discrepancy`.
  *(Verified by: integration ledger tests, E2E receiving flow)*

- **Given** received stock sitting in a receiving location
  **When** the Receiver scans a destination `Active` bin in a `storage` zone and confirms put-away
  **Then** an immutable `putaway` `StockMovement` moves the quantity from the receiving location to the storage bin while preserving total warehouse `on_hand_quantity`.
  *(Verified by: integration ledger tests, E2E receiving flow)*

### Story 3: Transfers, Stock Counts & Write-Offs

**As a** Warehouse Worker (with the corresponding permission) or Approver
**I want** to transfer stock between bins, perform location stock counts, and request or approve write-offs
**So that** physical movements and inventory corrections are always traceable in the ledger without negative stock.

- **Given** an item with sufficient `available_quantity` in a source bin
  **When** an authorized worker scans the source bin, item, positive integer quantity, and destination bin
  **Then** a `transfer` `StockMovement` atomically decrements the source `StockLevel` and increments the destination `StockLevel` inside a single database transaction, rejecting any attempt that would cause negative available stock.
  *(Verified by: integration transaction tests, concurrency tests)*

- **Given** a worker submits a `CountSession` variance or a `WriteOffRequest` with a reason
  **When** the `WriteOffRequest` is pending, `reserved_quantity` is held; when a Manager or Administrator approves or rejects the variance or write-off
  **Then** approval atomically emits an `adjustment` or `write_off` `StockMovement` and releases the reservation, while rejection releases the reservation without altering `on_hand_quantity`.
  *(Verified by: unit permission tests, integration approval tests, E2E flow)*

### Story 4: Orders, FIFO Picking, Packing, Consolidation & Shipping

**As a** Picker, Packer, and Manager/Administrator
**I want** orders allocated strictly from `storage` zones using FIFO, split into tote-sized pick tasks, packed into parcels, consolidated by customer, and shipped
**So that** customer orders are fulfilled accurately with full traceability for any discrepancy.

- **Given** an order containing `Active` items with sufficient `available_quantity` in `storage` zones
  **When** a Manager or Administrator releases the order
  **Then** stock is allocated strictly from `storage` bins in FIFO order (earliest receipt, tie-broken by bin code) with row-level locks incrementing `reserved_quantity`, splitting into multiple pick tasks whenever warehouse unit, weight, or volume limits are exceeded; insufficient stock fails with `INSUFFICIENT_STOCK`.
  *(Verified by: integration allocation & locking tests)*

- **Given** a Picker executing a pick task with an empty tote (`container`) and smart line switching
  **When** the Picker scans an item belonging to another line of the same task, confirms picked quantities, and scans a packing `drop` location on submit; and a Packer subsequently packs items into one or more `Package` records into a consolidation `bin`
  **Then** `pick` and `drop` movements update stock cleanly; the consolidation bin accepts the package only if empty or containing packages for the same customer; any mismatch flags a `Discrepancy` linked to the picker, sets the order to `On Hold (Discrepancy)` until re-pick or logged override, and marking shipped writes `ship` movements.
  *(Verified by: integration fulfillment tests, E2E desktop & mobile fulfillment tests)*

### Story 5: Role-Filtered Performance Analytics

**As a** Manager/Administrator or Warehouse Worker
**I want** real-time operational performance visibility filtered strictly by role permissions
**So that** managers can spot bottlenecks and anomalies while workers track only their personal safe output without public rankings.

- **Given** workers clocking in and out of `Shift` windows and completing Floor tasks
  **When** a `task.completed` domain event is published
  **Then** daily analytics rollups update and broadcast live via the warehouse Durable Object, exposing full metrics (speed, error rates, idle gaps, anomaly flags, click-through to tasks) only to users holding full-analytics permissions.
  *(Verified by: integration rollup & WebSocket tests, E2E dashboard tests)*

- **Given** an authenticated worker without full-analytics permissions viewing their personal analytics screen
  **When** they select any date range from their `hireDate` onward
  **Then** the API and UI return only safe personal metrics (bins visited, units, weight, SKUs) and strictly omit speed, error rates, peer comparisons, or rankings.
  *(Verified by: API authorization tests, E2E worker analytics tests)*

### Story 6: Workspace, Onboarding, Roles, Localization & Billing

**As an** Organization Owner or Staff Member
**I want** to sign up, onboard staff without email, manage preset and custom roles, switch between Ukrainian and English, and upgrade from Free to Pro via Paddle Sandbox
**So that** teams can adopt the workspace securely in minutes on free infrastructure.

- **Given** a Manager creating a new staff member without sending any email
  **When** the Manager chooses QR/link Google-account binding or a one-time temporary password
  **Then** the worker completes onboarding via that single-use token or changes their temporary password on first sign-in, and every endpoint enforces the union of permissions across the member's assigned roles (denying `receiving` to `picker`, and denying `staff`, `role`, and `billing` management to `administrator`).
  *(Verified by: unit RBAC tests, integration auth & onboarding tests, E2E auth flow)*

- **Given** a workspace operating under Free plan limits or upgrading via Paddle Sandbox, or a visitor opening the public demo
  **When** a subscription webhook arrives, a user switches between `uk` and `en`, or database storage reaches the 90% threshold
  **Then** `WebhookEvent` deduplication ensures idempotent plan updates, `next-intl` renders localized UI while translating API error codes, and the storage guard cleans only technical leftovers and resets the demo organization without touching real tenants' business data.
  *(Verified by: integration webhook, i18n, and storage guard tests, E2E mobile/desktop locale smoke tests)*

## Out of Scope (v1)

- Gamification, points, streaks, and public worker leaderboards (post-MVP design in `docs/features/gamification.md`).
- Expiry date and lot/batch tracking (post-MVP design in `docs/features/expiry-and-lots.md`).
- Dedicated "Clear a bin" single-tap bulk operation (post-MVP design in `docs/features/clear-bin.md`).
- Carrier integrations, driver dispatch routes, and last-mile delivery tracking.
- Cross-warehouse stock transfers with in-transit states.
- In-app printable barcode/QR label generation (PDF/ZPL).
- Accounting, invoicing, and external ERP/1C/marketplace integrations.
- Dedicated CRM management screens and platform super-admin console.
- Native iOS/Android mobile applications (covered by responsive web and installable PWA).
- Dark theme (light theme only in v1).
- Outbound email sending of any kind (invites, password resets, newsletters).
- Real-money payment processing (Paddle Sandbox only).
