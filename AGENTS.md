# Warehouse Core Operations (WCO) — Agent Instructions

Primary entry point for AI agents and contributors working in `warehouse-core-operations` (`@wco/*`).

## Documentation Map

- [`docs/glossary.md`](docs/glossary.md) — Canonical English and Ukrainian domain terminology.
- [`docs/requirements.md`](docs/requirements.md) — MVP User Stories, `Given / When / Then` acceptance criteria, and Out of Scope boundaries.
- [`docs/architecture/README.md`](docs/architecture/README.md) — System overview, monorepo boundaries, and request/realtime flows.
- [`docs/architecture/backend.md`](docs/architecture/backend.md) — Hono Workers API, modular monolith domains, auth, RBAC, Durable Objects, Cron Triggers.
- [`docs/architecture/frontend.md`](docs/architecture/frontend.md) — Next.js App Router (Desk & Floor modes), Serwist PWA, W3C tokens, i18n (`uk`/`en`).
- [`docs/architecture/data-model.md`](docs/architecture/data-model.md) — Tenant/warehouse scoping, Drizzle schema conventions, ledger invariants, constraints.
- [`docs/architecture/decisions.md`](docs/architecture/decisions.md) — Architecture Decision Log (`ADR-001` through `ADR-010`).
- [`docs/features/`](docs/features/gamification.md) — Post-MVP extension designs (`gamification.md`, `expiry-and-lots.md`, `clear-bin.md`).
- [`data/seed.json`](data/seed.json) — Deterministic synthetic dataset consumed by `db:seed`.

## Commands

### Windows Local Toolchain (`fnm`)

`node` is not on the default Windows `PATH` in this environment. Prefix Node and pnpm commands with `fnm exec --using=default --`:

```powershell
fnm exec --using=default -- node scripts/validate-docs.mjs
fnm exec --using=default -- pnpm.cmd install
fnm exec --using=default -- pnpm.cmd dev
fnm exec --using=default -- pnpm.cmd build
fnm exec --using=default -- pnpm.cmd lint
fnm exec --using=default -- pnpm.cmd typecheck
fnm exec --using=default -- pnpm.cmd test
fnm exec --using=default -- pnpm.cmd test:integration
fnm exec --using=default -- pnpm.cmd test:e2e
fnm exec --using=default -- pnpm.cmd db:migrate
fnm exec --using=default -- pnpm.cmd db:seed
fnm exec --using=default -- pnpm.cmd db:reset
```

### Standard CI / POSIX Commands

```bash
node scripts/validate-docs.mjs
pnpm dev
pnpm build
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm test:e2e
pnpm db:migrate
pnpm db:seed
pnpm db:reset
```

## Non-Obvious Conventions

- **No abbreviations anywhere:** Use `snake_case` in PostgreSQL and `camelCase` in TypeScript via Drizzle, always with full words (`quantity`, never `qty`; `description`, never `desc`).
- **Permissions, not role names:** Every API handler and UI action checks a permission key from `packages/shared`. Preset roles are read-only (clonable); custom roles are data. `manager` is the top role; `administrator` cannot manage staff, roles/permissions, or billing; `picker` has no Receiving access.
- **Modular monolith boundaries:** Backend modules own their routes, services, and database tables. Cross-module communication happens only via module service interfaces or the `DomainEvent` outbox—never by querying another module's tables directly.
- **Ledger & measurements integrity:** `StockMovement` is append-only; `StockLevel` is updated inside the same transaction with database `CHECK` constraints enforcing `on_hand_quantity >= 0`, `reserved_quantity >= 0`, and `reserved_quantity <= on_hand_quantity`. Item dimensions (`width`, `height`, `length`) must be `>= 0.01` mm and weight `>= 0.01` g.
- **Light theme only & token styling:** Never add dark mode. Style all components in `packages/ui` and `apps/web` strictly using CSS variables generated from W3C Design Tokens (`packages/ui`) and owned Radix/shadcn primitives.
- **Bilingual UI & error codes:** Support `uk` and `en` from day one via `next-intl`. API responses return machine-readable error codes; the frontend translates them. Never translate user-entered catalog text.
- **Free-tier & zero-email guardrails:** Zero credit-card services, zero outbound emails, and zero artificial keep-alive pingers. Password hashing uses WebCrypto `PBKDF2-SHA256` tuned well under Cloudflare Workers' 10 ms CPU limit.
- **Dependency version policy:** Always install and use the latest compatible stable package versions (`pnpm add <package>@latest`) for new tools and libraries; hold back a major version only when blocked by an explicit peer-dependency constraint (for example, `typescript@6` vs `typescript@7` while `typescript-eslint` requires `<6.1.0`), and document the constraint.
