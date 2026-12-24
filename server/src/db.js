import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("Set DATABASE_URL in server/.env");
const adapter = new PrismaPg({ connectionString, connectionTimeoutMillis: 5000 });
export const prisma = new PrismaClient({ adapter });
