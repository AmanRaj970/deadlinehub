import { Router } from "express";
import { createHash, randomBytes } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { prisma } from "./src/db.js";
import { requireUser } from "./auth/index.js";

const router = Router();
const digest = (code) => createHash("sha256").update(code).digest("hex");
const newCode = () => randomBytes(10).toString("hex").toUpperCase();
const summary = {
  id: true,
  name: true,
  description: true,
  _count: { select: { memberships: true } },
};
const missing = (res) =>
  res.status(404).json({ error: "Classroom unavailable." });
const clean = (value) => (typeof value === "string" ? value.trim() : "");

router.use(requireUser);
router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (req.method === "POST") {
    const origin = req.get("Origin");
    if (origin && origin !== "http://localhost:5173")
      return res.sendStatus(403);
    if (!req.is("application/json")) return res.sendStatus(415);
  }
  next();
});
const limit = rateLimit({
  windowMs: 15 * 60000,
  limit: 40,
  keyGenerator: (req) => req.user.id,
  message: { error: "Too many attempts. Try again in 15 minutes." },
});

router.get("/", async (req, res) => {
  const memberships = await prisma.membership.findMany({
    where: { userId: req.user.id },
    orderBy: { joinedAt: "desc" },
    select: { role: true, classroom: { select: summary } },
  });
  res.json({
    classes: memberships.map(({ role, classroom }) => ({ ...classroom, role })),
  });
});

router.post("/", limit, async (req, res) => {
  const name = clean(req.body?.name),
    description = clean(req.body?.description);
  if (!name || name.length > 150 || description.length > 500)
    return res
      .status(400)
      .json({
        error: "Enter a name up to 150 characters and a description up to 500.",
      });
  const code = newCode(),
    userId = req.user.id;
  // Prisma commits both the classroom and creator membership together.
  const classroom = await prisma.classroom.create({
    data: {
      name,
      description: description || null,
      createdBy: userId,
      inviteCodeHash: digest(code),
      memberships: { create: { userId, role: "ADMIN" } },
    },
    select: summary,
  });
  res.status(201).json({ classroom, code });
});

router.post("/join", limit, async (req, res) => {
  const code = clean(req.body?.code).replace(/[\s-]/g, "").toUpperCase();
  if (!/^[A-F0-9]{20}$/.test(code))
    return res
      .status(400)
      .json({ error: "Check the 20-character invite code." });
  // Lock the matched row until membership is written, so rotation cannot race a join.
  const id = await prisma.$transaction(async (tx) => {
    const [room] =
      await tx.$queryRaw`SELECT id FROM classrooms WHERE invite_code_hash = ${digest(code)} FOR SHARE`;
    if (!room) return null;
    await tx.membership.create({
      data: { userId: req.user.id, classroomId: room.id, role: "STUDENT" },
    });
    return room.id;
  });
  if (!id)
    return res.status(404).json({ error: "Invalid or replaced invite code." });
  res.status(201).json({ id });
});

router.param("id", (req, res, next, id) => {
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id))
    return missing(res);
  next();
});
router.get("/:id/members", async (req, res) => {
  const room = await prisma.classroom.findFirst({
    where: {
      id: req.params.id,
      memberships: { some: { userId: req.user.id } },
    },
    select: {
      memberships: {
        orderBy: { joinedAt: "asc" },
        select: { role: true, user: { select: { name: true } } },
      },
    },
  });
  if (!room) return missing(res);
  res.json({
    members: room.memberships.map((m) => ({ name: m.user.name, role: m.role })),
  });
});

router.post("/:id/invite", limit, async (req, res) => {
  const code = newCode();
  const result = await prisma.classroom.updateMany({
    where: {
      id: req.params.id,
      memberships: { some: { userId: req.user.id, role: "ADMIN" } },
    },
    data: { inviteCodeHash: digest(code) },
  });
  if (!result.count) return missing(res);
  res.json({ code });
});
router.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.code === "P2002" && req.path === "/join")
    return res
      .status(409)
      .json({ error: "You already belong to this classroom." });
  res.status(500).json({ error: "Could not complete the classroom request." });
});
export default router;
