import { PrismaClient } from "@prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";

const allowedRoles = new Set([
  "merchant_reviewer", "support_agent", "account_manager", "operations_viewer",
  "catalog_reviewer", "finance_reviewer", "finance_approver", "audit_viewer",
]);

function createClient() {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) throw new Error("DATABASE_URL is required to grant a staff role.");
  const url = new URL(rawUrl);
  if (url.protocol !== "mysql:" || !url.hostname || !url.pathname.slice(1)) {
    throw new Error("DATABASE_URL must be a complete mysql:// connection string.");
  }
  return new PrismaClient({
    adapter: new PrismaMariaDb({
      host: url.hostname,
      port: Number(url.port || 3306),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: decodeURIComponent(url.pathname.slice(1)),
      connectionLimit: 5,
      ssl: url.searchParams.get("ssl") === "true" ? { rejectUnauthorized: true } : undefined,
    }),
  });
}

const email = process.env.STAFF_EMAIL?.trim().toLowerCase();
const role = process.env.STAFF_ROLE?.trim();
if (!email || !role || !allowedRoles.has(role)) {
  throw new Error(`Set STAFF_EMAIL and STAFF_ROLE to one of: ${[...allowedRoles].join(", ")}.`);
}

const prisma = createClient();
try {
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) throw new Error("No user exists with STAFF_EMAIL. Register that account first.");
  await prisma.staffRole.upsert({
    where: { userId_role: { userId: user.id, role } },
    create: { userId: user.id, role },
    update: {},
  });
  console.log(`Granted ${role} to ${email}.`);
} finally {
  await prisma.$disconnect();
}
