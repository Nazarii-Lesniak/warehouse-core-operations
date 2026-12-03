# Warehouse Core Operations (WCO)

<!-- Replace <owner>/<repo> with your GitHub repository slug when publishing -->
[![CI](https://img.shields.io/badge/CI-4--Job%20Workflow-blue)](#ci-workflow)
[![Node.js](https://img.shields.io/badge/Node.js-26-339933)](#prerequisites)
[![pnpm](https://img.shields.io/badge/pnpm-12.23.0-f69220)](#prerequisites)
[![License](https://img.shields.io/badge/License-Private-lightgrey)](#)

Multi-tenant warehouse management system built for real-time floor execution and desk administration, supporting bilingual (`uk` / `en`) light-theme-only PWA workflows across desktop and mobile scanners.

## Architecture Summary

The repository is structured as a `pnpm` + Turborepo monorepo (`@wco/*`):

| Workspace | Package | Purpose |
| --- | --- | --- |
| `apps/web` | `@wco/web` | Next.js App Router frontend (Desk & Floor modes), `next-intl` (`uk`/`en`), Serwist PWA, Playwright E2E suite |
| `apps/api` | `@wco/api` | Hono API for Cloudflare Workers (`workerd`) & Node local dev (`@hono/node-server`), Better Auth, OpenAPI + Scalar docs, Durable Object hub |
| `packages/shared` | `@wco/shared` | Domain constants, RBAC permission keys, Zod validation schemas, machine-readable error codes |
| `packages/ui` | `@wco/ui` | W3C Design Tokens, generated CSS custom properties (light theme only), shared React UI primitives |
| `packages/db` | `@wco/db` | Drizzle ORM schema (`@neondatabase/serverless` for `workerd` & `pg` for Node), migrations, deterministic seed (`data/seed.json`) |

## AI-First Development Workflow

WCO follows a strict docs-as-code and story-by-story verification workflow:

- **Canonical Specifications & Decisions:** Product glossary ([`docs/glossary.md`](docs/glossary.md)), MVP user stories ([`docs/requirements.md`](docs/requirements.md)), system architecture ([`docs/architecture/`](docs/architecture/README.md)), and ADRs `ADR-001` through `ADR-010` ([`docs/architecture/decisions.md`](docs/architecture/decisions.md)) live alongside code and are validated in CI via `scripts/validate-docs.mjs`.
- **Agent Instructions:** [`AGENTS.md`](AGENTS.md) captures non-obvious repository conventions (full-word naming with zero abbreviated quantity or description identifiers, permission-key RBAC checks, append-only stock ledger invariants, light-theme token styling, and bilingual error codes).
- **Story-by-Story Verification:** Each feature story is implemented with schema constraints, unit tests, PostgreSQL integration tests, and desktop/mobile Playwright E2E coverage before moving to the next story.

## Local Setup

### Prerequisites

- **Node.js 26** (see [`.nvmrc`](.nvmrc))
- **pnpm 12.23.0** (`packageManager` in [`package.json`](package.json))
- **Docker** (for local PostgreSQL 17 via [`docker-compose.yml`](docker-compose.yml))

### 1. Environment & Database

Copy `.env.example` to `.env` (optional for defaults; local scripts fall back to `postgresql://postgres:postgres@localhost:5432/wco`) and start PostgreSQL:

```bash
cp .env.example .env
docker compose up -d postgres
```

### 2. Install, Migrate, Seed, and Run

```bash
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev
```

- Web app: `http://localhost:3000/en` (and `http://localhost:3000/uk`)
- API server: `http://localhost:8787` (`/api/v1/health`, `/api/v1/docs`)

### Windows Toolchain Note (`fnm`)

If `node` is not on your default Windows `PATH`, prefix Node and `pnpm.cmd` commands with `fnm exec --using=default --`:

```powershell
fnm exec --using=default -- pnpm.cmd install
fnm exec --using=default -- pnpm.cmd db:migrate
fnm exec --using=default -- pnpm.cmd db:seed
fnm exec --using=default -- pnpm.cmd dev
```

## Verification & Scripts

| Command | Scope |
| --- | --- |
| `node scripts/validate-docs.mjs` | Validates required docs, ADRs, naming rules, and `data/seed.json` invariants |
| `pnpm lint` | ESLint across all workspaces and root scripts |
| `pnpm typecheck` | Next.js typegen + TypeScript `tsc --noEmit` across all workspaces |
| `pnpm test` | Vitest unit tests across workspaces |
| `pnpm test:integration` | Vitest integration tests against PostgreSQL 17 |
| `pnpm build` | Production builds (`@wco/web` Next.js build + workspace type/bundle checks) |
| `pnpm test:e2e` | Playwright Chromium E2E tests (desktop `1280x800` & mobile `390x844`) |
| `node scripts/benchmark-stub.mjs` | Runs the foundation benchmark harness stub |

## CI Workflow

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) defines 4 jobs on `push` (`main`), `pull_request` (`main`), `workflow_dispatch`, and weekly `schedule` (`0 3 * * 0`):

1. **`lint-and-typecheck`**: Runs `validate-docs.mjs`, `pnpm lint`, and `pnpm typecheck`.
2. **`unit-and-integration`**: Starts `postgres:17-alpine`, runs `pnpm db:migrate`, `pnpm db:seed`, `pnpm test`, and `pnpm test:integration`.
3. **`e2e`**: Starts `postgres:17-alpine`, installs Playwright Chromium, runs `pnpm db:migrate`, `pnpm db:seed`, `pnpm build`, and `pnpm test:e2e`.
4. **`benchmark`**: Runs on `workflow_dispatch` and weekly `schedule` against `postgres:17-alpine`, invoking `node scripts/benchmark-stub.mjs`.

Dependency updates are automated weekly for `npm` (`pnpm`) and `github-actions` via [`.github/dependabot.yml`](.github/dependabot.yml).
