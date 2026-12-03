# Frontend Architecture (`apps/web` & `packages/ui`)

## Application Modes

`apps/web` is a single Next.js App Router application serving two operational modes:

- **Desk Mode:** Dense data tables with keyset pagination, instant trigram-backed catalog/location search, Recharts operational dashboards (via shadcn chart wrappers), warehouse/zone/location configuration, role permissions matrix, and billing settings. Fully responsive—tables collapse into mobile cards on narrow viewports so Managers and Administrators can inspect everything on a phone.
- **Floor Mode:** Mobile-first, one-task-per-screen execution designed for one-hand use on warehouse phones and scanners.

## Scanning, PWA & Offline Queue

- **Barcode Scanning:** Uses native `BarcodeDetector` API where supported, `zxing-wasm` fallback for iOS Safari/unsupported browsers, and keyboard-emulated HID handheld scanner input.
- **Smart Line Switching:** Scanning an item belonging to a different line of the active multi-line task switches focus directly to that line; scanning an unrelated item displays an immediate localized error.
- **PWA Caching (Serwist):** Pre-caches the app shell and static assets; uses network-first strategies for live operational queries.
- **Offline Confirmations:** Starting a new task requires connectivity. Once a task is loaded, line confirmation actions are queued in IndexedDB with client-generated idempotency keys and replayed on reconnect. If stock changed concurrently, the server rejects negative stock and the UI presents safe recovery choices (adjust to available quantity with a shortage discrepancy, flag for manager review, or discard the stale action).

## Design System & Visual Direction

- **Tokens (`packages/ui`):** Authored in W3C Design Tokens JSON format and compiled by Style Dictionary into CSS custom properties consumed by Tailwind v4.
- **Light Theme Only:** No dark theme or theme switcher in v1.
- **Component Ownership:** UI primitives follow the shadcn/ui copy-in pattern built on accessible Radix UI primitives, styled exclusively through semantic design tokens (`surface`, `text`, `border`, `status`, `accent`).

## Internationalization (`next-intl`)

- **Locales:** Ukrainian (`uk`) and English (`en`) supported from day one, stored as per-user preference with clean locale routing (`/uk/...`, `/en/...`).
- **Translation Boundary:** Static UI chrome, validation messages, and API error codes are translated in `apps/web`. User-authored data (item names, descriptions, customer names) is rendered verbatim without automatic translation.
