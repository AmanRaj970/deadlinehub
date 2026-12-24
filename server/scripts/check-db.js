import { prisma } from "../src/db.js";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";

const rollback = new Error("Expected rollback");
const email = randomUUID() + "@example.invalid";
try {
  await prisma.$transaction(async tx => {
    const user = await tx.user.create({ data: { name: "Test", email, passwordHash: "test-only" } });
    const room = await tx.classroom.create({ data: { name: "Test class", createdBy: user.id } });
    const member = { userId: user.id, classroomId: room.id, role: "ADMIN" };
    await tx.membership.create({ data: member });
    const task = await tx.deadline.create({ data: {
      classroomId: room.id, createdBy: user.id, subject: "DBMS", category: "LAB",
      title: "Lab 4", dueDate: new Date("2027-01-12T17:00:00+05:30")
    } });
    await tx.progress.create({ data: { userId: user.id, deadlineId: task.id, completedAt: new Date() } });
    const next = new Date("2027-01-14T17:00:00+05:30");
    await tx.deadline.update({ where: { id: task.id, version: 1 }, data: { dueDate: next, version: 2 } });
    await tx.deadlineHistory.create({ data: { deadlineId: task.id, changedBy: user.id,
      oldDueDate: task.dueDate, newDueDate: next, reason: "Extension", version: 2 } });
    assert.equal(await tx.progress.count({ where: { deadlineId: task.id } }), 1);
    // The deliberate duplicate must fail and roll back the whole transaction.
    try {
      await tx.membership.create({ data: member });
    } catch (err) {
      if (err.code === "P2002") throw rollback;
      throw err;
    }
    assert.fail("Duplicate membership accepted");
  }).catch(err => { if (err !== rollback) throw err; });
  assert.equal(await prisma.user.findUnique({ where: { email } }), null);
  console.log("PASS: six tables, deadline extension, duplicate protection and rollback.");
} finally {
  await prisma.$disconnect();
}
