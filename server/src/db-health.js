import { prisma } from "./db.js";

export async function databaseHealth(req, res) {
  try {
    await prisma.classroom.findFirst({ select: { id: true } });
    res.json({ database: "ready" });
  } catch {
    res.status(503).json({ database: "unavailable" });
  }
}
