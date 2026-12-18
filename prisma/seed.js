import { PrismaClient } from "@prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { getMysqlConnectionOptions } from "../src/lib/mysql-connection.js";

function createClient() {
  return new PrismaClient({
    adapter: new PrismaMariaDb(getMysqlConnectionOptions(process.env.DATABASE_URL, 5)),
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
