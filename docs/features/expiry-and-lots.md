# Post-MVP Feature: Expiry Dates & Lots (FEFO)

## Intent

Support perishable, batch-tracked, or serialized inventory requiring lot numbers, expiry dates, and First-Expired-First-Out (FEFO) picking without breaking non-lot items.

## Additive Architecture Fit

- **Additive Catalog Extension (`packages/db`):**
  - Add optional `track_lots` (`boolean`, default `false`) and `track_expiry` (`boolean`, default `false`) columns to `items`.
  - Add `lots` table (`id`, `organization_id`, `item_id`, `lot_code`, `expires_at`, `created_at`).
- **Ledger & Stock Projection Extension:**
  - Add nullable `lot_id` foreign key to `stock_movements` and `stock_levels`.
  - Extend `stock_levels` uniqueness from `(item_id, location_id)` to `UNIQUE NULLS NOT DISTINCT (item_id, location_id, lot_id)` (or an equivalent partial unique index for `lot_id IS NULL`) so non-lot items retain a single projection row per `(item_id, location_id)`.
- **Fulfillment Strategy:**
  - Extend the `fulfillment` allocation strategy interface to sort by `lots.expires_at ASC NULLS LAST` before falling back to v1 FIFO (`earliest receipt`, tie-broken by `locations.code`).
- **Floor UI:** When an item has `track_lots = true`, Floor receiving/transfer/picking screens prompt for lot code / expiry scan using existing `packages/shared` zod refinements.
