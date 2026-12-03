# Architecture Overview

Warehouse Core Operations (`WCO`) is a multi-tenant TypeScript monorepo (`@wco/*`, managed with pnpm workspaces and Turborepo) separating the browser client (`apps/web`) from a domain-modular backend API (`apps/api`) backed by PostgreSQL (`packages/db`).

## Workspace Packages

- `apps/web` — Next.js App Router frontend (Desk mode + Floor PWA mode), `next-intl` (`uk`/`en`), Serwist service worker, Recharts wrappers.
- `apps/api` — Hono REST + OpenAPI 3.1 API on Cloudflare Workers, Better Auth, `WarehouseHub` Durable Object for realtime WebSockets, Cron Triggers.
- `packages/ui` — W3C Design Tokens JSON compiled via Style Dictionary to Tailwind v4 CSS variables (light theme only) + owned Radix/shadcn primitives.
- `packages/db` — Drizzle ORM schema modules, SQL migrations (`pg_trgm`, `CHECK` constraints), Neon serverless WebSocket + local `pg` client factory, idempotent `seedDatabase`.
- `packages/shared` — Shared zod schemas, permission registry, preset role definitions, API error codes, measurement/quantity validators.

## Request & Realtime Flow

1. **HTTP / REST:** Browser calls `/api/*` on `apps/web`. Next.js rewrites `/api/*` to the Cloudflare Worker (`apps/api`), keeping session cookies strictly first-party.
2. **Realtime WebSockets:** Authenticated clients request a short-lived, single-use WebSocket ticket from `apps/api`, then connect directly to the warehouse's `WarehouseHub` Durable Object on the Worker.
3. **Persistence:** `apps/api` connects to Neon PostgreSQL via the Neon serverless WebSocket pool in production/preview and standard `pg` against Docker PostgreSQL in local dev and CI.

## Architecture Index

- [`backend.md`](backend.md) — API structure, modular monolith domains, auth, RBAC, billing, Durable Objects, Cron Triggers.
- [`frontend.md`](frontend.md) — Desk & Floor modes, PWA/offline queue, scanning, W3C design tokens, i18n.
- [`data-model.md`](data-model.md) — Scoping, Drizzle tables, ledger invariants, constraints, migration strategy.
- [`decisions.md`](decisions.md) — Architecture Decision Records (`ADR-001` through `ADR-010`).
