# Post-MVP Feature: Clear a Bin Operation

## Intent

Allow an authorized worker or supervisor to empty all remaining SKUs from a physical bin (e.g., before rack maintenance or bin consolidation) in one guided Floor workflow.

## Additive Architecture Fit

- **Permission Registry (`packages/shared`):** Add `locations.clear` permission key and assign it to appropriate preset/custom roles without changing role-checking middleware.
- **Ledger Absorption (`inventory` module):**
  - No schema changes required on `stock_levels` or `stock_movements`.
  - Either record a new canonical movement type `clear_bin` (or emit atomic `transfer` / `write_off` movements per item in the bin) inside one database transaction, preserving `on_hand_quantity >= 0` and full movement auditability.
  - Emits `stock.moved` and `location.cleared` outbox events so `WarehouseHub` updates live dashboards automatically.
- **Floor UI (`apps/web`):** Add a single-purpose "Clear Bin" Floor screen that scans the source bin, displays every non-zero `StockLevel` in that bin, scans a destination bin (or submits a `WriteOffRequest` for damaged remnants), and confirms atomically.
