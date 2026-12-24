import { prisma } from "./src/db.js";

export class AccessError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Authenticate first with requireUser. Pass the signed-in ID, never a body field.
export async function classroomAction(req, adminOnly, work) {
  const classroomId = req.params.id;
  const userId = req.user.id;
  return prisma.$transaction(
    async (tx) => {
      // Serialize changes to this room. Read roles and count admins AFTER taking the lock.
      const [room] =
        await tx.$queryRaw`SELECT id, created_by FROM classrooms WHERE id = ${classroomId}::uuid FOR UPDATE`;
      const actor =
        room &&
        (await tx.membership.findUnique({
          where: { userId_classroomId: { userId, classroomId } },
        }));
      if (!actor) throw new AccessError(404, "Classroom unavailable.");
      const owner = actor.userId === room.created_by;
      if (adminOnly && !owner && actor.role !== "ADMIN")
        throw new AccessError(403, "Only classroom admins can do that.");
      return work(tx, actor, room.created_by);
    },
    { isolationLevel: "ReadCommitted" },
  );
}
