# Architecture Decision Log

Chronological record of foundational architectural decisions for Warehouse Core Operations (`WCO`).

## ADR-001: TypeScript Monorepo with pnpm Workspaces & Turborepo

- **Status:** Accepted
- **Context:** The web frontend, edge API, database schema, shared validators/permissions, and design tokens must stay strongly typed and synchronized without duplicate definitions.
- **Decision:** Organize the repository as a pnpm workspace + Turborepo monorepo under scope `@wco/*` (`apps/web`, `apps/api`, `packages/shared`, `packages/ui`, `packages/db`).
- **Consequences:** Single source of truth for zod contracts, permission keys, and tokens; straightforward CI caching across lint, typecheck, unit, integration, and E2E suites.

## ADR-002: Next.js Frontend on Vercel + Hono API & Durable Objects on Cloudflare Workers

- **Status:** Accepted
- **Context:** We need a modern React/Next.js frontend, a clean API boundary for future integrations, low-latency WebSockets without paid realtime brokers, and zero artificial keep-alive pinging on free tiers.
- **Decision:** Host `apps/web` on Vercel Hobby and `apps/api` (Hono) on Cloudflare Workers with a per-warehouse `WarehouseHub` Durable Object. Next.js rewrites `/api/*` to the Worker so auth cookies stay first-party; WebSockets connect directly to the Worker using short-lived single-use tickets.
- **Consequences:** Eliminates cold-start sleep issues and paid WebSocket vendors while keeping browser cookies first-party and API boundaries explicit.

## ADR-003: PostgreSQL on Neon with Drizzle ORM & `pg_trgm`

- **Status:** Accepted
- **Context:** Ledger integrity requires ACID transactions and row-level locking, instant catalog search requires trigram indexing, and hosting must remain free without pausing permanently after idle days.
- **Decision:** Use Neon PostgreSQL (serverless WebSocket pool in Workers, standard `pg` against Docker Postgres locally and in CI) with Drizzle ORM and `pg_trgm` indexes.
- **Consequences:** Full transactional SQL constraints and branching on Neon free tier (1 GB cap), requiring careful transaction driver testing on Workers and a storage guard (ADR-010).

## ADR-004: Paddle Sandbox Behind `BillingProvider` Adapter

- **Status:** Accepted
- **Context:** Stripe is unsupported in Ukraine, real money must never flow in v1, and subscription logic must remain decoupled from a single payment vendor.
- **Decision:** Place all subscription operations behind an internal `BillingProvider` interface, implementing `PaddleBillingProvider` against Paddle Sandbox with signature verification and `WebhookEvent` deduplication.
- **Consequences:** Zero credit-card requirement, verified Ukraine compatibility, and clean swap-in path for future providers.

## ADR-005: Cloudinary Free Tier for Item Photos

- **Status:** Accepted
- **Context:** Item records require photos for `Active` status, while object storage alternatives like Cloudflare R2 require a credit card on file.
- **Decision:** Use Cloudinary's free tier with short-lived signed upload signatures issued by `apps/api`.
- **Consequences:** Zero credit-card dependency and direct browser-to-Cloudinary uploads without proxying binary payloads through Cloudflare Workers.

## ADR-006: Permission-Key RBAC & Data-Driven Roles

- **Status:** Accepted
- **Context:** Organizations need preset roles plus Pro-tier custom roles without duplicating authorization logic or hard-coding role checks across endpoints.
- **Decision:** Define a single canonical permission registry in `packages/shared`. Roles store arrays of permission keys; members hold multiple roles whose permissions merge via union. Endpoints and UI check permission keys exclusively.
- **Consequences:** Adding custom roles or shifting role capabilities requires zero business-logic rewrites, while strictly enforcing boundaries (e.g., `picker` denied receiving, `administrator` denied staff/billing).

## ADR-007: Immutable `StockMovement` Ledger + Transactional `StockLevel` Projection

- **Status:** Accepted
- **Context:** Warehouse inventory must be fully auditable (who, when, why) while supporting fast availability queries and strict prevention of negative stock under concurrency.
- **Decision:** Every inventory change appends an immutable `StockMovement` row and atomically updates `StockLevel` (`on_hand_quantity`, `reserved_quantity`) inside the same transaction, guarded by database `CHECK` constraints (`on_hand_quantity >= 0`, `reserved_quantity >= 0`, `reserved_quantity <= on_hand_quantity`).
- **Consequences:** Guarantees ledger-to-balance consistency even under concurrent picks, transfers, or offline sync replays.

## ADR-008: Better Auth with WebCrypto `PBKDF2-SHA256` & Google OAuth (Zero Email)

- **Status:** Accepted
- **Context:** Cloudflare Workers free tier limits CPU to ~10 ms per request, and outbound email services are explicitly excluded in v1.
- **Decision:** Use Better Auth with Google OAuth and username + password backed by native WebCrypto `PBKDF2-SHA256` tuned under the 10 ms budget. Staff onboarding uses QR/copyable single-use Google-link tokens or one-time temporary passwords shown once on screen.
- **Consequences:** Fast Workers-compatible hashing, zero email infrastructure, and frictionless onboarding for floor workers.

## ADR-009: Light-Theme-Only W3C Design Tokens, Style Dictionary, Tailwind v4 & Owned Radix Primitives

- **Status:** Accepted
- **Context:** Consistent, accessible UI across Desk and Floor modes must be built systematically without styling drift or premature dark-mode maintenance.
- **Decision:** Store design tokens in W3C JSON in `packages/ui`, compile to CSS variables via Style Dictionary for Tailwind v4, copy in Radix-based shadcn/ui primitives styled strictly via tokens, use Recharts for charts, and enforce light theme only.
- **Consequences:** Visual polish and palette updates happen centrally in token JSON without rewriting component markup.

## ADR-010: Automated 90% Storage Guard Cron Trigger

- **Status:** Accepted
- **Context:** Neon's free tier provides a 1 GB storage budget that could fill up over time from sessions, webhook logs, outbox events, and demo churn.
- **Decision:** Run a scheduled Worker Cron Trigger checking PostgreSQL size; when usage reaches `>= 90%`, automatically purge expired sessions/tickets, processed `WebhookEvent` and idempotency records older than 30 days, and published `DomainEvent` rows, then reset `demo-warehouse` to `data/seed.json`.
- **Consequences:** Keeps free-tier storage healthy automatically while guaranteeing real tenant business and ledger records are never deleted.
