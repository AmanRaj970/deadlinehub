import { classroomAction, AccessError } from "./classroom-access.js";
import { Category } from "@prisma/client";

function text(value, label, max, required = false) {
  if (value == null && !required) return null;
  if (
    typeof value !== "string" ||
    value.trim().length > max ||
    (required && !value.trim())
  )
    throw new AccessError(
      400,
      "Check " + label + " (maximum " + max + " characters).",
    );
  return value.trim() || null;
}
function fields(body) {
  if (!Object.values(Category).includes(body.category))
    throw new AccessError(400, "Select a category.");
  // The web form sends a canonical ISO UTC timestamp with milliseconds.
  const dueDate = new Date(body.dueDate);
  if (
    !Number.isFinite(+dueDate) ||
    dueDate.toISOString() !== body.dueDate ||
    dueDate.getUTCFullYear() < 1000 ||
    dueDate.getUTCFullYear() > 9999
  )
    throw new AccessError(400, "Enter a valid deadline.");
  return {
    title: text(body.title, "title", 200, true),
    subject: text(body.subject, "subject", 100, true),
    category: body.category,
    description: text(body.description, "instructions", 3000),
    source: text(body.source, "source", 500),
    dueDate,
  };
}
const conflict = () =>
  new AccessError(
    409,
    "This deadline changed. Reload the list before trying again.",
  );
export function mountDeadlines(router, limit) {
  const path = "/:id/deadlines";
  router.get(path, async (req, res) => {
    const result = await classroomAction(
      req,
      false,
      async (tx, actor, ownerId) => {
        const deadlines = await tx.deadline.findMany({
          where: { classroomId: actor.classroomId },
          orderBy: [{ status: "asc" }, { dueDate: "asc" }],
          include: { creator: { select: { name: true } } },
        });
        // Sequential batches keep this transaction on one pg connection.
        const scope = { deadline: { classroomId: actor.classroomId } };
        const revisions = await tx.deadlineHistory.findMany({
          where: scope,
          orderBy: { version: "desc" },
          include: { editor: { select: { name: true } } },
        });
        const history = new Map();
        for (const rev of revisions) {
          if (!history.has(rev.deadlineId)) history.set(rev.deadlineId, []);
          history.get(rev.deadlineId).push(rev);
        }
        const marks = await tx.progress.findMany({
          where: { ...scope, userId: actor.userId },
          select: { deadlineId: true, completedAt: true },
        });
        const times = new Map(marks.map((m) => [m.deadlineId, m.completedAt]));
        return {
          deadlines: deadlines.map((d) => ({
            ...d,
            history: history.get(d.id) || [],
            completedAt: times.get(d.id) ?? null,
          })),
          canManage: actor.userId === ownerId || actor.role === "ADMIN",
        };
      },
    );
    res.json(result);
  });
  router.post(path, limit, async (req, res) => {
    const item = await classroomAction(req, true, (tx, actor) =>
      tx.deadline.create({
        data: {
          ...fields(req.body ?? {}),
          classroomId: actor.classroomId,
          createdBy: actor.userId,
        },
      }),
    );
    res.status(201).json(item);
  });
  for (const action of ["edit", "cancel"]) {
    router.post(path + "/:deadlineId/" + action, limit, async (req, res) => {
      const result = await classroomAction(req, true, async (tx, actor) => {
        const id = req.params.deadlineId,
          body = req.body ?? {};
        const where = { id, classroomId: actor.classroomId };
        const old =
          /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id) &&
          (await tx.deadline.findFirst({ where }));
        if (!old) throw new AccessError(404, "Deadline unavailable.");
        if (old.version !== body.version || old.status !== "ACTIVE")
          throw conflict();
        const reason = text(body.reason, "reason", 500, true);
        const changes =
          action === "cancel" ? { status: "CANCELLED" } : fields(body);
        const changed = Object.keys(changes).filter((k) =>
          k === "dueDate" ? +changes[k] !== +old[k] : changes[k] !== old[k],
        );
        if (!changed.length)
          throw new AccessError(
            400,
            "Change at least one field before saving.",
          );
        const details = changed
          .filter((k) => k !== "dueDate")
          .map((k) => k + ": " + (old[k] ?? "—") + " → " + (changes[k] ?? "—"));
        const updated = await tx.deadline.updateMany({
          where: { ...where, version: body.version, status: "ACTIVE" },
          data: { ...changes, version: { increment: 1 } },
        });
        if (updated.count !== 1) throw conflict();
        const version = old.version + 1;
        await tx.deadlineHistory.create({
          data: {
            deadlineId: id,
            changedBy: actor.userId,
            version,
            oldDueDate: old.dueDate,
            newDueDate: changes.dueDate ?? old.dueDate,
            reason: [reason, ...details].join("\n"),
          },
        });
        return { id, version };
      });
      res.json(result);
    });
  }
}
