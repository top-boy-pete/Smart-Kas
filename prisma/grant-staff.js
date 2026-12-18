import dotenv from "dotenv";
import { PrismaClient } from "@prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { getMysqlConnectionOptions } from "../src/lib/mysql-connection.js";

dotenv.config({ path: ".env.local" });
dotenv.config();

const allowedRoles = new Set([
  "merchant_reviewer", "support_agent", "account_manager", "operations_viewer",
  "catalog_reviewer", "finance_reviewer", "finance_approver", "audit_viewer",
  "technical_control",
]);

function createClient() {
  return new PrismaClient({
    adapter: new PrismaMariaDb(getMysqlConnectionOptions(process.env.DATABASE_URL, 5)),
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
