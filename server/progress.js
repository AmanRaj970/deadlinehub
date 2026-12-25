import { classroomAction, AccessError } from "./classroom-access.js";

// Filter in PostgreSQL before returning any rows to the caller.
export const ownProgress = (userId) => ({
  where: { userId },
  select: { completedAt: true },
});
export function personalDeadline({ progress, ...deadline }) {
  return { ...deadline, completedAt: progress[0]?.completedAt ?? null };
}

export function mountProgress(router, limit) {
  router.post(
    "/:id/deadlines/:deadlineId/progress",
    limit,
    async (req, res) => {
      const { deadlineId } = req.params;
      const completed = req.body?.completed;
      if (typeof completed !== "boolean" || Object.keys(req.body).length !== 1)
        throw new AccessError(400, "Send only a boolean completed field.");
      if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(deadlineId))
        throw new AccessError(404, "Deadline unavailable.");
      const result = await classroomAction(
        req,
        false,
        async (tx, { userId, classroomId }) => {
          const item = await tx.deadline.findFirst({
            where: { id: deadlineId, classroomId },
            select: { status: true },
          });
          if (!item) throw new AccessError(404, "Deadline unavailable.");
          if (item.status !== "ACTIVE")
            throw new AccessError(
              409,
              "This deadline was cancelled. Reload the list.",
            );
          const where = { userId_deadlineId: { userId, deadlineId } };
          const previous = await tx.progress.findUnique({
            where,
            select: { completedAt: true },
          });
          // A retried completion keeps the original time. Undo never creates a row.
          if (Boolean(previous?.completedAt) === completed)
            return { completedAt: previous?.completedAt ?? null };
          const completedAt = completed ? new Date() : null;
          return tx.progress.upsert({
            where,
            create: { deadlineId, userId, completedAt },
            update: { completedAt },
            select: { completedAt: true },
          });
        },
      );
      res.json(result);
    },
  );
}
