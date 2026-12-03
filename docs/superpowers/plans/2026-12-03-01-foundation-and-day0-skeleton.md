# Warehouse Ops — Plan 1: Foundation & Day-0 Skeleton Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Establish the docs-as-code baseline (Phases 0–4), TypeScript monorepo skeleton, W3C design tokens pipeline, PostgreSQL + Drizzle schema and deterministic seed, Cloudflare Workers Hono API with OpenAPI 3.1 + Workers-safe Auth + Durable Object, Next.js `uk`/`en` PWA shell with first-party API proxy, and 4-job GitHub Actions CI.

**Architecture:** pnpm workspaces + Turborepo monorepo (`packages/shared`, `packages/ui`, `packages/db`, `apps/api`, `apps/web`). Every business operation enforces permission keys (never role names), tenant isolation (`organization_id`), and warehouse scoping; the browser calls the Workers API via Next.js `/api/*` rewrites for first-party cookies and connects WebSockets directly to a per-warehouse Durable Object via single-use tickets.

**Tech Stack:** TypeScript (strict), Node 26 (managed via `fnm` locally), pnpm 12, Turborepo, Drizzle ORM, PostgreSQL 17 (`pg_trgm` + Docker locally / Neon serverless WebSocket pool on Workers), Hono + `@hono/zod-openapi` + Scalar, Better Auth (WebCrypto `PBKDF2-SHA256` + Google OAuth), Cloudflare Workers + Durable Objects, Next.js App Router, `next-intl` (`uk`/`en`), Serwist PWA, Tailwind v4, Style Dictionary + W3C Design Tokens, Radix UI (`shadcn/ui` copy-in pattern), Vitest, Playwright, ESLint, GitHub Actions.

**Spec:** [2026-12-02-warehouse-ops-design.md](file:///c:/Users/nazarii/dev/pet/temporary-template/docs/superpowers/specs/2026-12-02-warehouse-ops-design.md) and roadmap [ai_first_project_design_plan.md](file:///C:/Users/nazarii/dev/.artifacts/ai_first_project_design_plan.md).

## Global Constraints

- Free tiers only; zero credit-card services; zero email sending (no Resend, no invite emails, no newsletters).
- Naming: `snake_case` in PostgreSQL, `camelCase` in TypeScript via Drizzle; **no abbreviations** anywhere (`quantity`, never `qty`; `description`, never `desc`).
- Measurements: item `width`, `height`, `length` minimum `0.01 mm` each; `weight` minimum `0.01 g`.
- Access control: check permission keys from `packages/shared`, never role names; preset roles are read-only (clonable); **Manager** is the top role; **Administrator** cannot create staff, manage roles/permissions, or manage billing; **Picker** has no Receiving access.
- UI: light theme only; `uk` and `en` locales from day one; Desk mode responsive on phones; API returns error codes, frontend translates.
- Workers free CPU limit (~10 ms/request): password hashing MUST use WebCrypto `PBKDF2-SHA256` verified under budget in tests.
- Neon 1 GB cap: schema and scripts support idempotent `db:seed` / `db:reset` and 90% storage cleanup targeting only technical leftovers + demo org reset.
- Working package scope: `@warehouse-ops/*` (folder remains `temporary-template` until renamed).
- Local Windows toolchain: Node `v26.13.1` is installed via `fnm`; run Node/pnpm scripts via `fnm exec --using=default -- ...` when `node` is not on the default shell `PATH`.

## Review Focus

1. **Permission leakage across roles (especially Picker receiving and Administrator staff/billing):** tests must explicitly assert `hasPermission` denies `receiving.execute` for `picker`, denies `staff.manage` and `billing.manage` for `administrator`, and merges multiple roles cleanly via union (pinned in Task 2).
2. **Invalid numeric boundaries on dimensions, weight, and quantities:** `0`, negative numbers, `0.009`, `NaN`, `Infinity`, and non-integer quantities (`1.5`) must be rejected by shared validators and DB `CHECK` constraints (pinned in Tasks 2 & 4).
3. **Ledger/stock integrity under direct writes & repeated seeding:** DB `CHECK` constraints must block negative `on_hand_quantity`, negative `reserved_quantity`, and `reserved_quantity > on_hand_quantity`; running `db:seed` twice must remain idempotent without duplicating rows (pinned in Task 4).
4. **Cloudflare Workers CPU budget, tenant isolation & WebSocket ticket replay:** WebCrypto `PBKDF2-SHA256` hash + verify must finish well inside Workers' 10 ms CPU budget; cross-tenant API access must return `403 FORBIDDEN`; a WebSocket ticket must succeed once and fail on replay (pinned in Task 5).
5. **Broken locale routing or mobile overflow in the responsive shell:** unknown locales must redirect cleanly to a supported locale (`en` or `uk`), switching locales must update translated UI text, and the mobile viewport (`390x844`) must have zero horizontal scroll overflow (pinned in Task 6).

---

## File Structure Map

- `AGENTS.md`, `README.md`, `docs/glossary.md`, `docs/requirements.md`, `docs/architecture/{README,backend,frontend,data-model,decisions}.md`, `docs/features/{gamification,expiry-and-lots,clear-bin}.md`, `data/seed.json`, `scripts/validate-docs.mjs` — Docs-as-code baseline and synthetic seed data.
- `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `eslint.config.mjs`, `.env.example`, `.nvmrc`, `docker-compose.yml` — Monorepo & local Postgres orchestration.
- `packages/shared/` — Permission registry, preset role matrix, API error codes, zod validators (`quantity`, dimensions, weight, locale).
- `packages/ui/` — W3C Design Tokens JSON, Style Dictionary build → CSS variables for Tailwind v4 (light theme only), owned Radix/`shadcn/ui` base primitives (`Button`, `Card`, `Badge`).
- `packages/db/` — Drizzle schema modules (`workspace`, `warehouse`, `catalog`, `inventory`, `billing`), Neon WS + `pg` client factory, SQL migrations (`pg_trgm` + `CHECK` constraints), idempotent `seedDatabase` + CLI (`db:seed`, `db:reset`).
- `apps/api/` — Cloudflare Worker Hono OpenAPI 3.1 API, WebCrypto PBKDF2 password module, Better Auth (username/password + Google OAuth), permission/tenant middleware, `WarehouseHub` Durable Object (single-use ticket WebSockets), Cron stub.
- `apps/web/` — Next.js App Router app, `/api/*` first-party proxy rewrite, `next-intl` (`uk`/`en`), Serwist PWA shell + manifest, `@warehouse-ops/ui` token stylesheet, Playwright desktop + mobile smoke tests.
- `.github/workflows/ci.yml`, `.github/dependabot.yml` — 4-job CI pipeline (`lint-and-typecheck`, `unit-and-integration`, `e2e`, `benchmark`) and dependency security updates.

---

### Task 1: Docs-as-Code Foundation & Deterministic Seed Data

**Files:**
- Create: `scripts/validate-docs.mjs`
- Create: `AGENTS.md`
- Create: `docs/glossary.md`
- Create: `docs/requirements.md`
- Create: `docs/architecture/README.md`
- Create: `docs/architecture/backend.md`
- Create: `docs/architecture/frontend.md`
- Create: `docs/architecture/data-model.md`
- Create: `docs/architecture/decisions.md`
- Create: `docs/features/gamification.md`
- Create: `docs/features/expiry-and-lots.md`
- Create: `docs/features/clear-bin.md`
- Create: `data/seed.json`

**Interfaces:**
- Consumes: `docs/superpowers/specs/2026-12-02-warehouse-ops-design.md`
- Produces: `data/seed.json` contract (`organization`, `warehouses[]`, `zones[]`, `locations[]`, `members[]`, `items[]`, `customers[]`, `initialMovements[]`) consumed by Task 4 `seedDatabase`; `AGENTS.md` command reference consumed by all future sessions.

- [ ] **Step 1: Write the failing docs & seed validator script**

Create `scripts/validate-docs.mjs` that exits non-zero unless:
1. All required docs exist (`AGENTS.md`, `docs/glossary.md`, `docs/requirements.md`, `docs/architecture/{README,backend,frontend,data-model,decisions}.md`, `docs/features/{gamification,expiry-and-lots,clear-bin}.md`, `data/seed.json`).
2. No doc under `docs/` or `AGENTS.md` contains `\bqty\b|_qty\b` except lines explaining the naming prohibition (matching `never \`qty\`` or `no \`qty\``).
3. `docs/requirements.md` contains all 6 MVP User Stories with `Given` / `When` / `Then` blocks and an `Out of Scope` section.
4. `data/seed.json` parses as JSON and contains:
   - `organization.slug === "demo-warehouse"`
   - 6 demo `members` covering the 6 preset roles (`manager`, `administrator`, `receiver`, `picker`, `packer`, `labeler`), each with `hireDate`
   - 1 warehouse with all 5 zone types (`receiving`, `labeling`, `storage`, `packing`, `consolidation`), at least one default `receiving` location, `storage` bins, a `drop` location, a `container` (tote), and a `consolidation` bin
   - items containing both Ukrainian and English names, at least one `Active` item (with barcode, `width >= 0.01`, `height >= 0.01`, `length >= 0.01`, `weight >= 0.01`, photo) and at least one `Draft` item (missing at least one operational field)
   - at least 2 `customers` and `initialMovements` using only `quantity > 0` integers.

- [ ] **Step 2: Run the validator to verify it fails**

Run: `fnm exec --using=default -- node scripts/validate-docs.mjs`
Expected: FAIL listing missing files.

- [ ] **Step 3: Author the Phase 0–4 documentation files and `data/seed.json`**

Write each file concisely (no fluff, English for all docs; Ukrainian + English sample item names in `data/seed.json`):
- `AGENTS.md`: lean documentation map, exact `fnm exec --using=default -- pnpm ...` commands (`dev`, `build`, `lint`, `typecheck`, `test`, `test:integration`, `test:e2e`, `db:migrate`, `db:seed`, `db:reset`), non-obvious conventions (no `qty`, permissions-not-roles, modular monolith boundaries, light theme only).
- `docs/glossary.md`: canonical English/Ukrainian definitions for Organization, Warehouse, Zone (`receiving`, `labeling`, `storage`, `packing`, `consolidation`), Location (`bin`, `drop`, `container`/tote), Item (`Draft`/`Active`/`Archived`), StockMovement, StockLevel (`on_hand_quantity`, `reserved_quantity`, `available_quantity`), Receipt, Order, Package, Task, Discrepancy, WriteOffRequest, CountSession, Shift, Role (Preset & Custom), Customer.
- `docs/requirements.md`: all 6 MVP User Stories (`As a ... I want ...`) with `Given / When / Then` Acceptance Criteria mapped cleanly to automated tests, plus explicit `Out of Scope (v1)` (no hard-coded seed counts).
- `docs/architecture/{README,backend,frontend,data-model,decisions}.md`: concise blueprint matching the approved spec, with ADR-001 through ADR-010 in `decisions.md` (monorepo, Next.js+Workers split, Neon Postgres, Paddle Sandbox behind `BillingProvider`, Cloudinary, permission-key RBAC + custom roles, immutable ledger + transactional `StockLevel`, WebCrypto PBKDF2 + Google OAuth, light-only W3C tokens + shadcn/ui copy-in, 90% storage guard).
- `docs/features/{gamification,expiry-and-lots,clear-bin}.md`: short extension specs proving how the architecture absorbs each post-MVP feature additively.
- `data/seed.json`: deterministic synthetic seed matching Step 1's contract.

- [ ] **Step 4: Run the validator to verify it passes**

Run: `fnm exec --using=default -- node scripts/validate-docs.mjs`
Expected: PASS (`OK: all docs and seed.json checks passed`).

- [ ] **Step 5: Commit**

```bash
git add AGENTS.md docs/glossary.md docs/requirements.md docs/architecture docs/features data/seed.json scripts/validate-docs.mjs
git commit -m "docs: add phase 0-4 documentation, architecture ADRs, and seed dataset"
```

---

### Task 2: Monorepo Root Config & `@warehouse-ops/shared` (Permissions, Errors & Validators)

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `eslint.config.mjs`, `.env.example`, `.nvmrc`
- Create: `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/vitest.config.ts`
- Create: `packages/shared/src/permissions.ts`
- Create: `packages/shared/src/errors.ts`
- Create: `packages/shared/src/validators.ts`
- Create: `packages/shared/src/index.ts`
- Test: `packages/shared/src/__tests__/permissions.test.ts`
- Test: `packages/shared/src/__tests__/validators.test.ts`

**Interfaces:**
- Consumes: none.
- Produces (`@warehouse-ops/shared`):
  - `PERMISSIONS` (`readonly` const object) and `type PermissionKey`
  - `PRESET_ROLE_KEYS` (`'manager' | 'administrator' | 'receiver' | 'picker' | 'packer' | 'labeler'`) and `PRESET_ROLE_PERMISSIONS: Record<PresetRoleKey, readonly PermissionKey[]>`
  - `resolveMemberPermissions(rolePermissionSets: ReadonlyArray<ReadonlyArray<PermissionKey>>): ReadonlySet<PermissionKey>`
  - `hasPermission(granted: ReadonlySet<PermissionKey>, required: PermissionKey): boolean`
  - `API_ERROR_CODES` and `type ApiErrorCode`
  - `itemDimensionsSchema`, `positiveQuantitySchema`, `localeSchema`, `itemStatusFromFields(fields)` returning `'draft' | 'active'` + `missingFields`

- [ ] **Step 1: Scaffold monorepo root configs and `packages/shared` package manifest + install dependencies**

Create root `package.json` (`private: true`, `packageManager: "pnpm@12.23.0"`, Turborepo scripts `dev`, `build`, `lint`, `typecheck`, `test`, `test:integration`, `test:e2e`, `db:migrate`, `db:seed`, `db:reset`), `pnpm-workspace.yaml` (`apps/*`, `packages/*`), `turbo.json`, `tsconfig.base.json` (`strict: true`, `noUncheckedIndexedAccess: true`, `moduleResolution: "Bundler"`), `eslint.config.mjs` (flat ESLint 9 + `typescript-eslint`), `.env.example`, `.nvmrc` (`26`), and `packages/shared/{package.json,tsconfig.json,vitest.config.ts}` with `zod` and `vitest`.
Run `pnpm install` (on Windows, with `BypassSandbox: true`).

- [ ] **Step 2: Write failing tests for permissions and validators (pins Review Focus #1 and #2)**

In `packages/shared/src/__tests__/permissions.test.ts`:
- Assert `PRESET_ROLE_PERMISSIONS.manager` includes every permission in `Object.values(PERMISSIONS)`.
- Assert `PRESET_ROLE_PERMISSIONS.administrator` includes `warehouses.manage`, `catalog.manage`, `orders.manage`, `analytics.view_all`, `approvals.manage`, and does NOT include `staff.manage`, `roles.manage`, `billing.manage`, or `organization.settings`.
- Assert `PRESET_ROLE_PERMISSIONS.picker` includes `orders.pick`, `stock.transfer`, `stock.count`, `write_offs.request`, and does NOT include `receiving.execute` or `catalog.update_parameters`.
- Assert `PRESET_ROLE_PERMISSIONS.receiver` includes `receiving.execute`, `catalog.upload_photo`, `catalog.add_barcode`, `catalog.update_dimensions`.
- Assert `PRESET_ROLE_PERMISSIONS.labeler` contains ONLY `stock.transfer`, `stock.count`, `analytics.view_own`.
- Assert `resolveMemberPermissions([PRESET_ROLE_PERMISSIONS.picker, PRESET_ROLE_PERMISSIONS.packer])` grants both `orders.pick` and `orders.pack` while still denying `receiving.execute`.
- Assert a custom role granting all permissions returns `true` for every `PermissionKey`.

In `packages/shared/src/__tests__/validators.test.ts`:
- Assert `itemDimensionsSchema` accepts `{ widthMillimeters: 0.01, heightMillimeters: 0.01, lengthMillimeters: 0.01, weightGrams: 0.01 }`.
- Assert `itemDimensionsSchema` rejects `0.009`, `0`, `-1`, `Number.NaN`, `Number.POSITIVE_INFINITY` for each field.
- Assert `positiveQuantitySchema` accepts `1`, `15` and rejects `0`, `-5`, `1.5`, `Number.NaN`.
- Assert `itemStatusFromFields` returns `{ status: 'draft', missingFields: ['photo'] }` when photo is missing, and `{ status: 'active', missingFields: [] }` when barcode, width/height/length, weight, and photo are all present.

- [ ] **Step 3: Run tests to verify they fail**

Run: `fnm exec --using=default -- pnpm --filter @warehouse-ops/shared test`
Expected: FAIL with missing module/export errors.

- [ ] **Step 4: Implement `permissions.ts`, `errors.ts`, `validators.ts`, and `index.ts` in `packages/shared/src/`**

Implement exact exports matching the `Interfaces` block and Section 10 preset matrix. Use full non-abbreviated names everywhere.

- [ ] **Step 5: Run tests, lint, and typecheck**

Run: `fnm exec --using=default -- pnpm --filter @warehouse-ops/shared test && fnm exec --using=default -- pnpm --filter @warehouse-ops/shared typecheck`
Expected: PASS (all tests green, 0 type errors).

- [ ] **Step 6: Commit**

```bash
git add package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json eslint.config.mjs .env.example .nvmrc packages/shared
git commit -m "feat(shared): scaffold monorepo and add permission registry and domain validators"
```

---

### Task 3: W3C Design Tokens Pipeline & Base UI Package (`packages/ui`)

**Files:**
- Create: `packages/ui/package.json`, `packages/ui/tsconfig.json`, `packages/ui/vitest.config.ts`
- Create: `packages/ui/tokens/core.tokens.json`
- Create: `packages/ui/style-dictionary.config.mjs`
- Create: `packages/ui/src/lib/cn.ts`
- Create: `packages/ui/src/components/button.tsx`
- Create: `packages/ui/src/components/card.tsx`
- Create: `packages/ui/src/components/badge.tsx`
- Create: `packages/ui/src/index.ts`
- Test: `packages/ui/src/__tests__/tokens.test.ts`

**Interfaces:**
- Consumes: `tsconfig.base.json`.
- Produces (`@warehouse-ops/ui`):
  - Exported stylesheet `@warehouse-ops/ui/tokens.css` (generated from `tokens/core.tokens.json` via Style Dictionary into Tailwind v4 `@theme` + `:root` CSS variables, light theme only)
  - `cn(...inputs)`
  - `Button`, `Card`, `CardHeader`, `CardTitle`, `CardContent`, `Badge`

- [ ] **Step 1: Add `packages/ui` manifest (`style-dictionary`, `@radix-ui/react-slot`, `class-variance-authority`, `clsx`, `tailwind-merge`, `react`) and install dependencies**

Run `pnpm install` (on Windows, with `BypassSandbox: true`).

- [ ] **Step 2: Write failing token pipeline test**

In `packages/ui/src/__tests__/tokens.test.ts`:
- Assert `packages/ui/src/generated/tokens.css` exists after running the token build and defines `--color-surface`, `--color-surface-muted`, `--color-text-primary`, `--color-brand-primary`, `--color-border-default`, `--radius-md`, `--spacing-md`.
- Assert generated CSS contains NO `.dark` or `prefers-color-scheme: dark` block (light theme only).
- Assert none of the component files in `packages/ui/src/components/*.tsx` contain hardcoded hex color literals (`/#[0-9a-fA-F]{3,8}\b/`).

- [ ] **Step 3: Run test to verify it fails**

Run: `fnm exec --using=default -- pnpm --filter @warehouse-ops/ui test`
Expected: FAIL (`tokens.css` not found).

- [ ] **Step 4: Implement W3C tokens JSON, Style Dictionary config, and base shadcn-pattern components**

- `packages/ui/tokens/core.tokens.json`: clean W3C DTCG format (`$value`, `$type`) for light-theme neutral surface, text, border, status (`success`, `warning`, `danger`), brand accent, spacing, radii, and font stacks.
- `packages/ui/style-dictionary.config.mjs`: builds `packages/ui/src/generated/tokens.css` with `:root` custom properties and Tailwind v4 `@theme` mappings.
- `packages/ui/src/components/{button,card,badge}.tsx`: Radix/CVA components styled exclusively via token-backed utility classes / `var(--...)`.
- Run `fnm exec --using=default -- pnpm --filter @warehouse-ops/ui build:tokens`.

- [ ] **Step 5: Run tests and typecheck**

Run: `fnm exec --using=default -- pnpm --filter @warehouse-ops/ui test && fnm exec --using=default -- pnpm --filter @warehouse-ops/ui typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/ui pnpm-lock.yaml
git commit -m "feat(ui): add W3C design tokens pipeline and base light-theme primitives"
```

---

### Task 4: Database Package (`packages/db`), Docker Postgres, Core Schema, Migrations & Deterministic `db:seed`

**Files:**
- Create: `docker-compose.yml`
- Create: `packages/db/package.json`, `packages/db/tsconfig.json`, `packages/db/drizzle.config.ts`, `packages/db/vitest.config.ts`
- Create: `packages/db/src/client.ts`
- Create: `packages/db/src/schema/workspace.ts`
- Create: `packages/db/src/schema/warehouse.ts`
- Create: `packages/db/src/schema/catalog.ts`
- Create: `packages/db/src/schema/inventory.ts`
- Create: `packages/db/src/schema/billing.ts`
- Create: `packages/db/src/schema/index.ts`
- Create: `packages/db/src/index.ts`
- Create: `packages/db/src/seed.ts`
- Create: `packages/db/src/reset.ts`
- Create: `packages/db/drizzle/0000_initial.sql` (via `drizzle-kit generate`)
- Test: `packages/db/src/__tests__/schema-and-seed.integration.test.ts`

**Interfaces:**
- Consumes: `@warehouse-ops/shared` (`PRESET_ROLE_PERMISSIONS`, `PermissionKey`), `data/seed.json`.
- Produces (`@warehouse-ops/db`):
  - `createDb(databaseUrl: string, driver?: 'node' | 'neon-ws'): { db: Database; close: () => Promise<void> }`
  - `type Database`
  - All Drizzle table definitions (`organizations`, `users`, `sessions`, `accounts`, `verifications`, `roles`, `members`, `memberRoles`, `memberWarehouses`, `staffInvites`, `auditLogs`, `domainEvents`, `warehouses`, `zones`, `locations`, `warehouseSettings`, `items`, `itemBarcodes`, `customers`, `stockMovements`, `stockLevels`, `subscriptions`, `webhookEvents`)
  - `seedDatabase(db: Database, seedData: SeedDataset): Promise<{ organizationId: string; warehouseId: string }>`

- [ ] **Step 1: Add `docker-compose.yml` (Postgres 17) and `packages/db` manifest (`drizzle-orm`, `drizzle-kit`, `pg`, `@neondatabase/serverless`, `@warehouse-ops/shared`) and install dependencies**

Run `pnpm install` (on Windows, with `BypassSandbox: true`). Start local Postgres with `docker compose up -d postgres` and verify readiness with `pg_isready`.

- [ ] **Step 2: Write failing integration test (pins Review Focus #2 and #3)**

In `packages/db/src/__tests__/schema-and-seed.integration.test.ts`:
- Connects to local Docker Postgres, runs migrations, calls `seedDatabase` twice in a row.
- Asserts organization, 6 preset roles, 6 demo members, 1 warehouse, 5 zones, items (including Draft & Active), and initial stock movements exist with exact expected counts (no duplicates after second seed run).
- Asserts `stock_levels.on_hand_quantity` equals `SUM(stock_movements.quantity)` per `(item_id, location_id)`.
- Asserts raw SQL `INSERT`/`UPDATE` violating `on_hand_quantity < 0`, `reserved_quantity < 0`, `reserved_quantity > on_hand_quantity`, or `stock_movements.quantity <= 0` fails with PostgreSQL check violation (`23514`).
- Asserts raw SQL `INSERT` into `items` with `width_millimeters = 0.00` or `weight_grams = 0.00` fails with check violation (`23514`).
- Asserts `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name ~ '(^|_)qty($|_)'` returns `0` rows.
- Asserts `SELECT extname FROM pg_extension WHERE extname = 'pg_trgm'` returns `1` row.

- [ ] **Step 3: Run integration test to verify it fails**

Run: `fnm exec --using=default -- pnpm --filter @warehouse-ops/db test:integration`
Expected: FAIL (schema/client modules not implemented).

- [ ] **Step 4: Implement Drizzle schema modules, dual `pg` / `@neondatabase/serverless` WebSocket client, migrations, and `seed.ts` / `reset.ts`**

- Enforce `snake_case` SQL names and `camelCase` TypeScript property names; zero `qty` abbreviations.
- Include SQL `CHECK` constraints on `stock_levels`, `stock_movements`, and `items` (`>= 0.01` when non-null).
- Include `CREATE EXTENSION IF NOT EXISTS pg_trgm` and GIN trigram / FTS indexes on `items(name, sku)` and unique `(organization_id, barcode)` on `item_barcodes`.
- Support both `node` (`pg.Pool`) and `neon-ws` (`@neondatabase/serverless` WebSocket `Pool`) in `createDb` so Workers transactions work identically.
- Generate migration via `drizzle-kit generate` and wire `pnpm db:migrate`, `pnpm db:seed`, `pnpm db:reset`.

- [ ] **Step 5: Run migrations, seed, and integration tests**

Run: `fnm exec --using=default -- pnpm db:migrate && fnm exec --using=default -- pnpm db:seed && fnm exec --using=default -- pnpm --filter @warehouse-ops/db test:integration`
Expected: PASS (all assertions green).

- [ ] **Step 6: Commit**

```bash
git add docker-compose.yml packages/db pnpm-lock.yaml
git commit -m "feat(db): add core Drizzle schema, pg_trgm migrations, and idempotent seed"
```

---

### Task 5: Hono API Skeleton on Cloudflare Workers (`apps/api`) — OpenAPI 3.1, Workers-Safe Auth, Permission Guard & Durable Object

**Files:**
- Create: `apps/api/package.json`, `apps/api/tsconfig.json`, `apps/api/wrangler.toml`, `apps/api/vitest.config.ts`
- Create: `apps/api/src/env.ts`
- Create: `apps/api/src/lib/password.ts`
- Create: `apps/api/src/modules/auth/auth.ts`
- Create: `apps/api/src/middleware/tenant.ts`
- Create: `apps/api/src/durable-objects/warehouse-hub.ts`
- Create: `apps/api/src/app.ts`
- Create: `apps/api/src/index.ts`
- Test: `apps/api/src/__tests__/password-cpu.test.ts`
- Test: `apps/api/src/__tests__/api-foundation.integration.test.ts`

**Interfaces:**
- Consumes: `@warehouse-ops/shared` (`PERMISSIONS`, `resolveMemberPermissions`, `hasPermission`, `API_ERROR_CODES`), `@warehouse-ops/db` (`createDb`, schema tables).
- Produces (`apps/api`):
  - `hashPassword(password: string): Promise<string>` and `verifyPassword(password: string, storedHash: string): Promise<boolean>`
  - `createApp(deps: ApiAppDeps): OpenAPIHono`
  - `requireAuth`, `requirePermission(permission: PermissionKey)`, `requireWarehouseAccess()` Hono middlewares
  - `WarehouseHub` Durable Object class (`fetch` for WebSocket upgrade with single-use ticket + `broadcast(event)` method)
  - Endpoints: `GET /api/v1/health`, `/api/v1/auth/*`, `GET /api/v1/me`, `POST /api/v1/warehouses/:warehouseId/ws-ticket`, `GET /api/openapi.json`, `GET /api/docs`

- [ ] **Step 1: Add `apps/api` manifest (`hono`, `@hono/zod-openapi`, `@scalar/hono-api-reference`, `better-auth`, `wrangler`, `@cloudflare/workers-types`, `@warehouse-ops/shared`, `@warehouse-ops/db`) and install dependencies**

Run `pnpm install` (on Windows, with `BypassSandbox: true`).

- [ ] **Step 2: Write failing unit & integration tests (pins Review Focus #4)**

In `apps/api/src/__tests__/password-cpu.test.ts`:
- Assert `hashPassword("CorrectHorse99!")` produces a salted `pbkdf2-sha256$...` string and `verifyPassword` returns `true` for the right password and `false` for wrong passwords.
- Measure wall/CPU time of `hashPassword` + `verifyPassword` (averaged across 5 runs) and assert each call completes in `< 8 ms` on WebCrypto so it fits safely within Cloudflare Workers' 10 ms free CPU limit.

In `apps/api/src/__tests__/api-foundation.integration.test.ts` (against Docker Postgres):
- `GET /api/v1/health` returns `200` with `{ status: "ok", database: "ok" }`.
- `GET /api/openapi.json` returns `200` with `openapi: "3.1.0"` and documents `/api/v1/health` and `/api/v1/me`.
- Username + password sign-up creates an org + user + `manager` role, sets a session cookie, and `GET /api/v1/me` returns the user, organization, and resolved permissions array (including `staff.manage`).
- Calling a `requirePermission('staff.manage')` test route as an authenticated `administrator` returns `403` with `{ code: "FORBIDDEN" }`.
- Calling `GET /api/v1/warehouses/:otherOrgWarehouseId/ws-ticket` with a warehouse belonging to another org returns `403` with `{ code: "FORBIDDEN" }`.
- Calling `POST /api/v1/warehouses/:warehouseId/ws-ticket` returns a short-lived ticket; consuming that ticket in `WarehouseHub` succeeds once and fails with `401` on replay.

- [ ] **Step 3: Run tests to verify they fail**

Run: `fnm exec --using=default -- pnpm --filter @warehouse-ops/api test && fnm exec --using=default -- pnpm --filter @warehouse-ops/api test:integration`
Expected: FAIL (modules not implemented).

- [ ] **Step 4: Implement `password.ts`, Better Auth config, tenant/permission middlewares, `WarehouseHub` Durable Object, `app.ts`, and `index.ts`**

- `password.ts`: WebCrypto `crypto.subtle.deriveBits` (`PBKDF2` + `SHA-256`, 16-byte random salt, tuned iteration count verified by `password-cpu.test.ts`, constant-time comparison).
- `auth.ts`: Better Auth using `drizzleAdapter`, `username` plugin + custom `password: { hash, verify }` wired to `password.ts`, Google OAuth configured when env vars present, zero email providers.
- `tenant.ts`: resolves authenticated member + active organization + union of role permissions from DB; never branches on role names.
- `warehouse-hub.ts`: Durable Object accepting WebSocket upgrades only with a valid, unconsumed, non-expired ticket; uses Workers Hibernation WebSocket API.
- `wrangler.toml`: configures Durable Object binding `WAREHOUSE_HUB` and nightly Cron Trigger stub (`0 2 * * *`).

- [ ] **Step 5: Run unit tests, integration tests, and typecheck**

Run: `fnm exec --using=default -- pnpm --filter @warehouse-ops/api test && fnm exec --using=default -- pnpm --filter @warehouse-ops/api test:integration && fnm exec --using=default -- pnpm --filter @warehouse-ops/api typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/api pnpm-lock.yaml
git commit -m "feat(api): add Hono OpenAPI skeleton, Workers-safe auth, permission middleware, and Durable Object"
```

---

### Task 6: Next.js Web Skeleton (`apps/web`) — First-Party Rewrite, `uk`/`en` i18n, Serwist PWA & Smoke E2E

**Files:**
- Create: `apps/web/package.json`, `apps/web/tsconfig.json`, `apps/web/next.config.ts`, `apps/web/postcss.config.mjs`
- Create: `apps/web/src/i18n/routing.ts`, `apps/web/src/i18n/request.ts`
- Create: `apps/web/messages/en.json`, `apps/web/messages/uk.json`
- Create: `apps/web/src/middleware.ts`
- Create: `apps/web/src/app/globals.css`, `apps/web/src/app/manifest.ts`, `apps/web/src/app/sw.ts`
- Create: `apps/web/src/app/[locale]/layout.tsx`, `apps/web/src/app/[locale]/page.tsx`
- Create: `apps/web/src/components/locale-switcher.tsx`
- Create: `apps/web/playwright.config.ts`
- Test: `apps/web/e2e/smoke.spec.ts`

**Interfaces:**
- Consumes: `@warehouse-ops/ui` (`tokens.css`, `Button`, `Card`, `Badge`), `@warehouse-ops/shared` (`localeSchema`, `API_ERROR_CODES`), `apps/api` via `/api/*` rewrite.
- Produces: runnable Next.js App Router shell at `/en` and `/uk`, PWA manifest at `/manifest.webmanifest`, Serwist service worker, Playwright E2E harness (desktop `1280x800` + mobile `390x844`).

- [ ] **Step 1: Add `apps/web` manifest (`next`, `react`, `react-dom`, `next-intl`, `@serwist/next`, `serwist`, `tailwindcss`, `@tailwindcss/postcss`, `@playwright/test`, `@warehouse-ops/ui`, `@warehouse-ops/shared`) and install dependencies**

Run `pnpm install` (on Windows, with `BypassSandbox: true`). Install Chromium for Playwright if needed (`pnpm --filter @warehouse-ops/web exec playwright install chromium`).

- [ ] **Step 2: Write failing Playwright E2E smoke test (pins Review Focus #5)**

In `apps/web/e2e/smoke.spec.ts` (configured in `playwright.config.ts` with both `desktop` and `mobile` `390x844` projects):
- Visiting `/en` renders English heading and `GET /api/v1/health` proxy badge showing API connected.
- Clicking the language switcher transitions to `/uk` and displays Ukrainian heading.
- Visiting an unsupported locale `/de` redirects cleanly to `/en` (or default supported locale) with status `200` after redirect (no `500`).
- `GET /manifest.webmanifest` returns `200` JSON with `display: "standalone"` and light `background_color`.
- On the mobile viewport (`390x844`), `document.documentElement.scrollWidth <= window.innerWidth` (zero horizontal overflow).

- [ ] **Step 3: Implement Next.js App Router shell, first-party `/api/*` rewrite, `next-intl` (`uk`/`en`), Serwist PWA, and token-styled landing shell**

- `next.config.ts`: configures `rewrites()` mapping `/api/:path*` → `${process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:8787'}/api/:path*`, wraps with `createNextIntlPlugin` and `withSerwist`.
- `messages/{en,uk}.json`: translated UI strings + error-code translations matching `API_ERROR_CODES`.
- `globals.css`: imports `@warehouse-ops/ui/tokens.css` and `@import "tailwindcss";` (light theme only).
- `page.tsx`: renders token-styled `Card`, `Badge`, and `LocaleSwitcher` demonstrating live `/api/v1/health` round-trip.

- [ ] **Step 4: Build web app and run Playwright E2E smoke tests**

Run: `fnm exec --using=default -- pnpm --filter @warehouse-ops/web build && fnm exec --using=default -- pnpm --filter @warehouse-ops/web test:e2e`
Expected: PASS on both desktop and mobile projects.

- [ ] **Step 5: Commit**

```bash
git add apps/web pnpm-lock.yaml
git commit -m "feat(web): add Next.js App Router shell with uk/en i18n, Serwist PWA, and API rewrite"
```

---

### Task 7: GitHub Actions 4-Job CI, Benchmark Harness Stub, Dependabot & README

**Files:**
- Create: `.github/workflows/ci.yml`
- Create: `.github/dependabot.yml`
- Create: `scripts/benchmark-stub.mjs`
- Create: `README.md`

**Interfaces:**
- Consumes: root `package.json` scripts (`lint`, `typecheck`, `test`, `test:integration`, `test:e2e`, `db:migrate`, `db:seed`), `scripts/validate-docs.mjs`.
- Produces: automated CI gate for all subsequent story PRs.

- [ ] **Step 1: Create `.github/workflows/ci.yml`, `.github/dependabot.yml`, `scripts/benchmark-stub.mjs`, and `README.md`**

- `.github/workflows/ci.yml` defines 4 jobs per Section 15/20:
  1. `lint-and-typecheck`: runs `node scripts/validate-docs.mjs`, `pnpm lint`, `pnpm typecheck`.
  2. `unit-and-integration`: spins up `postgres:17` service container, runs `pnpm db:migrate`, `pnpm db:seed`, `pnpm test`, `pnpm test:integration`.
  3. `e2e`: spins up `postgres:17`, builds apps, runs `pnpm test:e2e` (desktop + mobile Chromium).
  4. `benchmark`: runs only on `workflow_dispatch` or weekly `schedule` (`0 3 * * 0`) against `postgres:17` (invokes `scripts/benchmark-stub.mjs`, expanded to 10M rows in Story 1/5).
- `.github/dependabot.yml`: weekly checks for `npm` (pnpm) and `github-actions`.
- `README.md`: product overview, architecture summary, AI-first workflow note, local setup (`docker compose up -d`, `pnpm db:migrate`, `pnpm db:seed`, `pnpm dev`), and CI status badge placeholders.

- [ ] **Step 2: Run the complete local verification suite**

Run: `fnm exec --using=default -- node scripts/validate-docs.mjs && fnm exec --using=default -- pnpm lint && fnm exec --using=default -- pnpm typecheck && fnm exec --using=default -- pnpm test && fnm exec --using=default -- pnpm test:integration && fnm exec --using=default -- pnpm build`
Expected: PASS across every package with 0 errors.

- [ ] **Step 3: Commit**

```bash
git add .github scripts/benchmark-stub.mjs README.md
git commit -m "ci: add 4-job GitHub Actions workflow, Dependabot, and README"
```
