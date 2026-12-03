# Domain Glossary

Canonical English terms and their Ukrainian equivalents used consistently across code, database schemas, APIs, UI, and documentation.

| English Term | Ukrainian Term | Definition & Invariants |
|---|---|---|
| **Organization** | Організація | Top-level tenant boundary (`organization_id`). Owns members, roles, catalog items, customers, subscription state, and one or more warehouses. |
| **Warehouse** | Склад | Physical facility scoped to an organization (`warehouse_id`). Contains zones, locations, stock levels, movements, orders, tasks, and shifts. |
| **Zone** | Зона | Logical area within a warehouse. Five canonical types: `receiving` (приймання), `labeling` (маркування), `storage` (зберігання), `packing` (пакування), and `consolidation` (консолідація). |
| **Location** | Комірка / Локація | Addressable position within a zone whose `code` doubles as its scannable barcode. Three kinds: `bin` (стелажна/складська комірка), `drop` (точка скидання в зоні пакування), and `container` (тарний ящик / tote). Status: `Active`, `Blocked`, or `Inactive`. |
| **Item** | Товар | Catalog SKU owned at organization level. Holds core typed fields, `specifications` JSON, `widthMillimeters`, `heightMillimeters`, `lengthMillimeters` (`>= 0.01` mm), `weightGrams` (`>= 0.01` g), barcodes, and photos. Status: `Draft` (missing any operational field), `Active` (ready for orders/picking), or `Archived`. |
| **StockMovement** | Рух товару | Immutable ledger entry recording a quantity change (`receive`, `putaway`, `transfer`, `pick`, `drop`, `pack`, `ship`, `write_off`, `adjustment`) with item, source location, destination location, positive integer `quantity`, actor, optional task, reason, and timestamp. |
| **StockLevel** | Залишок товару | Transactional balance per `(item_id, location_id)` maintained alongside `StockMovement`. Tracks `on_hand_quantity` (sum of movements), `reserved_quantity` (allocated to picks or pending write-offs), and derived `available_quantity = on_hand_quantity - reserved_quantity` (`>= 0`). |
| **Receipt** | Приймання (накладна) | Inbound document listing expected items and quantities (`expected_quantity`, `counted_quantity`). Discrepancies (shortage, overage, defect) are linked on confirmation. |
| **Order** | Замовлення | Single-customer outbound fulfillment contract (never merged across orders). Statuses: `Draft`, `Released`, `Picking`, `Packing`, `On Hold (Discrepancy)`, `Consolidated`, `Shipped`, `Cancelled`. |
| **Package** | Пакунок / Посилка | Physical parcel assembled during packing for a single order. Contains packed lines `(item, quantity)` and sits in a consolidation `bin`. |
| **Task** | Завдання | Assignable Floor-mode unit of work (`receive`, `transfer`, `pick`, `pack`, `count`) with `TaskLine` items, optional tote (`container`), assignee, and lifecycle timestamps (`created`, `started`, `completed`). |
| **Discrepancy** | Розбіжність | Recorded operational mismatch (`defect`, `shortage`, `overage`, `wrong_item`) linked to a task, task line, and responsible actor when known. |
| **WriteOffRequest** | Запит на списання | Approval-gated stock removal request (`pending`, `approved`, `rejected`) holding `reserved_quantity` until a Manager or Administrator resolves it. |
| **CountSession** | Інвентаризація | Stock verification session comparing expected vs counted quantities per location; variances become pending adjustments awaiting Manager or Administrator approval. |
| **Shift** | Зміна | Worker time window started and ended explicitly by the worker. Idle-gap detection and shift duration analytics operate strictly within active shifts. |
| **Role (Preset & Custom)** | Роль (стандартна та власна) | Named set of permission keys. Six read-only clonable preset roles ship with every organization (`manager`, `administrator`, `receiver`, `picker`, `packer`, `labeler`). Custom roles (Pro plan) combine arbitrary permission keys; a member's effective permissions are the union across all assigned roles. |
| **Member** | Співробітник / Учасник | Authenticated user belonging to an organization with `name`, `hireDate`, assigned roles, and optional warehouse scope filter. |
| **Customer** | Клієнт | Minimal recipient record (`name`, `phone`, `address`, optional `externalCode`) attached to orders and enforced by the consolidation-bin rule. |
