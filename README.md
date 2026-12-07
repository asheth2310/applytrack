# Applytrack

An accessible, mobile-first job application tracker. It uses **Next.js 16 (App Router) + TypeScript**, a REST API with **Zod** validation, and **PostgreSQL**, and it's containerized for **Google Cloud Run** with Cloud SQL.

**Live demo:** https://applytrack-gilt.vercel.app (on Vercel. Every push to `main` redeploys.)

It's built to **WCAG 2.2 AA**. Every screen state (empty, populated, validation errors, modal dialog) is checked by automated axe audits in light mode, dark mode and on a phone viewport, and the whole flow is tested keyboard-only.

![Desktop](docs/desktop.png)

| Dark mode | Mobile (Pixel 7) |
|---|---|
| ![Dark](docs/desktop-dark.png) | ![Mobile](docs/mobile.png) |

## Results

| Check | Result |
|---|---|
| axe-core, WCAG 2.0/2.1/2.2 A + AA rules | **0 violations** across 4 UI states × 3 profiles (desktop, mobile, dark) |
| Lighthouse Accessibility | **100** mobile / **100** desktop |
| Lighthouse Best Practices / SEO | 100 / 100 |
| Lighthouse Performance (median of 3) | **98** mobile / **92** desktop. LCP 0.8 s, CLS 0 |
| Unit + integration tests (Vitest) | 23 passing, including the repository suite against **real PostgreSQL 16** |
| End-to-end tests (Playwright + Chrome) | 7 scenarios × 3 profiles = 21 passing, plus 7 more against the Postgres backend |
| Touch targets | Every visible control ≥ 44 px (enforced by a test) |
| Horizontal overflow on a 412 px phone | None (enforced by a test) |

Lighthouse was run with `scripts/lighthouse.mjs` against a local production build on a 2-vCPU VM, with demo data loaded.

## Accessibility features

- **Skip link**, landmark regions, and one `h1` with an ordered heading outline.
- **Labelled controls everywhere.** Icon-free buttons carry context for screen readers ("Delete Backend Engineer at Globex").
- **Error summary pattern.** On an invalid submit, focus moves to a summary that links to each invalid field. Fields get `aria-invalid` and `aria-describedby` pointing to their message.
- **Live region** (`role="status"`) announces adds, status changes, deletes and filter result counts.
- **Native `<dialog>`** for delete confirmation. It traps focus, closes with Escape, and focus starts on "Cancel" (the safe action).
- **Focus management** after actions: back to the Company field after adding, to the list heading after deleting.
- **Filter chips** are real buttons with `aria-pressed`, grouped in a `fieldset`/`legend`.
- **Color contrast ≥ 4.5:1** in both themes. Status isn't conveyed by color alone (there's a text badge too). `prefers-reduced-motion` and `forced-colors` are respected.
- **Mobile first:** single column on phones, two columns on tablets, sidebar plus card grid on desktop.

## Architecture

```
app/
  page.tsx                     server component: SSR of list + counts
  api/applications/route.ts    GET (filter, search), POST (validate -> 201 / 422 field errors)
  api/applications/[id]/...    GET, PATCH, DELETE
  api/health/route.ts          Cloud Run liveness + DB readiness
components/Board.tsx           client UI: form, filters, cards, dialog, live region
lib/schema.ts                  Zod schemas shared by API and UI error messages
lib/repo.ts                    Repo interface -> PgRepo (Postgres) | MemoryRepo (dev/tests)
db/schema.sql                  table, CHECK constraints, indexes
```

- **Repository pattern.** `DATABASE_URL` set means PostgreSQL; unset means an in-memory store, so the app runs with zero setup.
- **Security:** every SQL statement is parameterized. Search escapes `%`/`_` so they can't act as LIKE wildcards. IDs are UUID-validated before querying. The database enforces CHECK constraints as defense in depth, URLs are restricted to http/https, and security headers are set (`X-Frame-Options`, `nosniff`, `Referrer-Policy`).
- **One store per process.** The repository instance lives on `globalThis` because Next.js compiles route handlers and pages into separate bundles. A regression test covers this: create via the API, reload, and expect the server-rendered list to include the item.

## Run it

```bash
npm install
npm run dev                          # in-memory store at http://localhost:3000

# with Postgres
createdb applytrack && psql applytrack -f db/schema.sql
DATABASE_URL=postgres://localhost/applytrack npm run dev
```

Tests:

```bash
npm run lint && npm run typecheck
TEST_DATABASE_URL=postgres://localhost/applytrack_test npm test   # unit + Postgres integration
npm run build && npm run test:e2e                                  # Playwright + axe
npm start & npm run lighthouse
```

## Deploy to Vercel

The live demo runs on Vercel, imported from this repo with the Next.js preset. Without `DATABASE_URL` it uses the in-memory store, so demo data resets whenever the serverless function cold-starts. To persist data, add a Postgres database (for example Neon from the Vercel Marketplace), run `db/schema.sql` against it, and set `DATABASE_URL` in the project's environment variables.

## Deploy to Google Cloud Run

The image is a multi-stage build that produces the Next.js standalone server. It runs as a non-root user and listens on port 8080.

```bash
# one-time setup
gcloud artifacts repositories create apps --repository-format=docker --location=us-west1
gcloud sql instances create applytrack-db --database-version=POSTGRES_16 --tier=db-f1-micro --region=us-west1
printf 'postgres://USER:PASS@/applytrack?host=/cloudsql/PROJECT:us-west1:applytrack-db' | \
  gcloud secrets create applytrack-database-url --data-file=-

# build + deploy
gcloud builds submit --config cloudbuild.yaml \
  --substitutions=_SQL_INSTANCE=PROJECT:us-west1:applytrack-db,SHORT_SHA=$(git rev-parse --short HEAD)
```

`cloudbuild.yaml` builds and pushes to Artifact Registry, then deploys to Cloud Run with the Cloud SQL connector and `DATABASE_URL` read from Secret Manager. It scales to zero with up to 3 instances.

CI (GitHub Actions) runs lint, typecheck, unit and integration tests against a Postgres 16 service, the production build, and the Playwright/axe suite against both the memory and Postgres backends.

## Next steps

- Authentication (per-user boards) via OAuth/OIDC.
- Drag-and-drop pipeline view with an accessible keyboard alternative.
- CSV import/export.
