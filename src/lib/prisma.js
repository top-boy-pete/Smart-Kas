import { PrismaClient } from "@prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { getMysqlConnectionOptions } from "./mysql-connection.js";

function createPrismaClient() {
  const adapter = new PrismaMariaDb(getMysqlConnectionOptions(process.env.DATABASE_URL));

  return new PrismaClient({ adapter });
}

const globalForPrisma = globalThis;
let client = globalForPrisma.prismaClient;

function getClient() {
  if (!client) {
    client = createPrismaClient();
    if (process.env.NODE_ENV !== "production") globalForPrisma.prismaClient = client;
  }
  return client;
}

export const prisma = new Proxy({}, {
  get(_target, property) {
    if (property === "then") return undefined;
    const instance = getClient();
    const value = Reflect.get(instance, property, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
