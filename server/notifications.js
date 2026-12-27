import { prisma } from "./src/db.js";
import { ownProgress } from "./progress.js";

const day = 86400000;
export function buildInbox(memberships, now) {
  const events = [];
  for (const { id, joinedAt, classroom } of memberships) {
    const start = Math.max(+joinedAt, now - 30 * day);
    for (const d of classroom.deadlines) {
      function add(kind, key, at, dueDate) {
        if (+at < start) return;
        events.push({
          membershipId: id,
          key: d.id + "/" + key,
          kind,
          room: { id: classroom.id, name: classroom.name },
          title: d.title,
          at: +at,
          dueDate,
        });
      }
      add(
        "New deadline",
        "new",
        d.createdAt,
        d.history[0]?.oldDueDate ?? d.dueDate,
      );
      for (const h of d.history) {
        const cancelled = d.status === "CANCELLED" && h.version === d.version;
        add(
          cancelled ? "Cancelled" : "Updated",
          h.version,
          h.changedAt,
          h.newDueDate,
        );
      }
      const left = +d.dueDate - now;
      if (
        d.status === "ACTIVE" &&
        !d.progress[0]?.completedAt &&
        left > 0 &&
        left <= day
      ) {
        const at = Math.max(
          +joinedAt,
          +d.createdAt,
          +d.dueDate - day,
          ...d.history
            .filter((h) => +h.oldDueDate !== +h.newDueDate)
            .map((h) => +h.changedAt),
        );
        add("Due soon", "due-" + +d.dueDate, at, d.dueDate);
      }
    }
  }
  return events
    .sort((a, b) => b.at - a.at || b.key.localeCompare(a.key))
    .slice(0, 100);
}

async function currentEvents(userId) {
  const now = Date.now();
  const memberships = await prisma.membership.findMany({
    where: { userId },
    select: {
      id: true,
      joinedAt: true,
      classroom: {
        select: {
          id: true,
          name: true,
          deadlines: {
            where: {
              OR: [
                { updatedAt: { gte: new Date(now - 30 * day) } },
                {
                  status: "ACTIVE",
                  dueDate: { gt: new Date(now), lte: new Date(now + day) },
                },
              ],
            },
            select: {
              id: true,
              title: true,
              status: true,
              createdAt: true,
              dueDate: true,
              version: true,
              progress: ownProgress(userId),
              history: {
                orderBy: { version: "asc" },
                select: {
                  version: true,
                  changedAt: true,
                  oldDueDate: true,
                  newDueDate: true,
                },
              },
            },
          },
        },
      },
    },
  });
  return buildInbox(memberships, now);
}

export function mountNotifications(router, limit) {
  router.get("/notifications", async (req, res) => {
    const events = await currentEvents(req.user.id);
    const receipts = events.length
      ? await prisma.notificationRead.findMany({
          where: {
            membership: { userId: req.user.id },
            eventKey: { in: events.map((e) => e.key) },
          },
          select: { eventKey: true },
        })
      : [];
    const read = new Set(receipts.map((r) => r.eventKey));
    res.json({
      items: events.map(({ membershipId, ...event }) => ({
        ...event,
        read: read.has(event.key),
      })),
    });
  });
  router.post("/notifications/read", limit, async (req, res) => {
    const keys = req.body?.keys;
    if (
      !Array.isArray(keys) ||
      !keys.length ||
      keys.length > 100 ||
      keys.some((k) => typeof k !== "string" || k.length > 120)
    )
      return res.status(400).json({ error: "Check notification selection." });
    // Only acknowledge events the current member could see, including for bulk reads.
    const selected = new Set(keys);
    const events = (await currentEvents(req.user.id)).filter((e) =>
      selected.has(e.key),
    );
    if (events.length !== selected.size)
      return res
        .status(409)
        .json({ error: "Inbox changed. Refresh and try again." });
    await prisma.notificationRead.createMany({
      data: events.map((e) => ({
        membershipId: e.membershipId,
        eventKey: e.key,
      })),
      skipDuplicates: true,
    });
    res.sendStatus(204);
  });
}
