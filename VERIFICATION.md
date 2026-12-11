# Verification

## Application checks

- `npm test` — all 12 focused tests passed after consolidating the app at the repository root.
- `npm run build` — Prisma Client generation and the Next.js production build passed.
  The build reports three existing Autoprefixer warnings about `end` alignment values in `app/globals.css`.
- `npm run lint` — not configured; `next lint` opens the interactive ESLint setup prompt.

## Database

`npm run db:status` — the local MySQL database `smart-kasdb` is up to date with
the initial Prisma migration. The database has
five marketplace categories seeded, and 26 application tables. A Prisma schema
diff previously returned no pending SQL changes. Credentials remain in the
ignored local `.env.local`; do not print or commit them.

## Cutover limits

Tests and build do not cover every authenticated workflow against a populated
database. Before production, run end-to-end checks for registration/login,
merchant document upload and review, complaints and audit, order transitions,
financial reporting, and staff role boundaries.

No Supabase data or media was imported. Checkout, payment, refunds, payout
execution, rider coordination, email verification, and password recovery are
not production-ready features.
