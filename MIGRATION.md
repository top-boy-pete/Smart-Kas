# Smart Kasua: Next.js and Prisma

The project root is the Next.js application. Prisma ORM 7.10.1 and MySQL are
the only application data backend. The old Vite/Supabase app and Supabase
configuration have been removed from the project tree.

## Architecture

- `app/`: Next.js App Router pages and same-origin API endpoints.
- `src/`: client application, Zustand store, API services, and server helpers.
- `prisma/schema.prisma`: MySQL data model.
- `prisma/migrations/`: versioned database migrations.
- `prisma/seed.js`: marketplace category seed data.
- `public/`: static assets.

The customer and merchant application remains client-rendered because it uses
browser storage and browser APIs. Database access and authorization are handled
by server-side Prisma API routes. Passwords are hashed; authentication uses
opaque, HttpOnly sessions.

## Consolidation

The Next.js app was promoted from the former `nextjs/` directory to the
repository root. Root package scripts, lockfile, environment template,
deployment configuration, and ignore rules now belong to Next.js. The root
Vite entry points, Supabase SDK/functions/migrations, and old React data
services were removed. The duplicate static logo was retained at
`public/smk.jpeg`.

No Supabase users, rows, or stored media were imported. The configured local
MySQL database remains the source of truth; its existing Prisma migration and
seed are unchanged.

## Current feature boundaries

Prisma/MySQL backs user accounts, sessions, catalog, merchant onboarding and
offers, merchant workflows, customer carts/questions/complaints, and staff
review and audit operations. Cloudinary remains the media provider.

The app does not yet create live customer orders or process payments, refunds,
payouts, rider assignment, email verification, or password recovery. Do not
enable real commerce until secure server-side checkout, provider integrations,
and their end-to-end tests are complete.

## Verification

The existing MySQL migration is deployed and the schema was previously
verified against Prisma. After consolidation, run:

```powershell
npm test
npm run build
npm run db:status
```

See [VERIFICATION.md](./VERIFICATION.md) for the latest results and remaining
production checks.
