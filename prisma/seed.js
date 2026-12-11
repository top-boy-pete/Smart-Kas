import { PrismaClient } from "@prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";

function createClient() {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) throw new Error("DATABASE_URL is required to seed MySQL.");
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

const categories = [
  { slug: "produce", name: "Fresh produce", sortOrder: 10 },
  { slug: "grains", name: "Grains & rice", sortOrder: 20 },
  { slug: "pantry", name: "Pantry", sortOrder: 30 },
  { slug: "protein", name: "Meat & fish", sortOrder: 40 },
  { slug: "household", name: "Household", sortOrder: 50 },
];

const prisma = createClient();
try {
  for (const category of categories) {
    await prisma.category.upsert({
      where: { slug: category.slug },
      create: category,
      update: { name: category.name, sortOrder: category.sortOrder, isActive: true },
    });
  }
} finally {
  await prisma.$disconnect();
}
