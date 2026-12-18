# Backend Setup

The production backend is Prisma ORM 7.10.1 with MySQL. The Prisma schema and
migrations are in `prisma/`; API handlers run in the Next.js server. Cloudinary
handles merchant media through server-signed requests.

## MySQL

1. Copy `.env.example` to `.env.local` if one does not already exist.
2. Set `DATABASE_URL` to a private MySQL connection string. Do not expose it
   through a `NEXT_PUBLIC_` variable or commit `.env.local`.
3. Enable the API with `NEXT_PUBLIC_BACKEND_ENABLED=true`.
4. Apply migrations and seed marketplace categories:

   ```powershell
   npm run db:status
   npm run db:migrate:deploy
   npm run db:seed
   npm run db:status
   ```

Use `npm run db:migrate:dev` only when intentionally creating a schema
migration during development. Do not reset a database containing data.

## Staff access

Register the staff user through the app, then grant the least-privilege role
from the server environment:

```powershell
$env:STAFF_EMAIL = "staff@example.com"
$env:STAFF_ROLE = "support_agent"
npm run db:grant-staff
```

Supported roles are validated by the grant script. `technical_control` grants
access to every current staff section and staff API; reserve it for a trusted
technical operator. Sensitive actions remain audited, and financial requests
cannot be approved by their own requester. Use separate accounts for requesting
and approving financial actions.

## Cloudinary

Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and
`CLOUDINARY_API_SECRET` as private server environment variables. Set
`NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` only for client-side delivery URLs.
Configure signed product and authenticated document uploads, and keep identity
documents private. Never expose the API secret to the browser.

## Operational limits

Checkout, payment initiation/verification, live order creation, refunds,
payout execution, rider assignment, email verification, and password recovery
are not implemented. Merchant order transition APIs operate on orders created
by trusted workflows; they do not create or charge orders.
