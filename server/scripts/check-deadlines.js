import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { prisma } from "../src/db.js";

if (process.env.NODE_ENV === "production")
  throw Error("Run only on a development database.");
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = randomUUID() + randomUUID();
const { mountAuth } = await import("../auth/index.js");
const { default: classes } = await import("../classrooms.js");
const app = express();
app.use(express.json());
mountAuth(app);
app.use("/api/classes", classes);
const users = [],
  rooms = [];
async function account() {
  const agent = request.agent(app);
  const data = {
    name: "Role test",
    email: randomUUID() + "@example.invalid",
    password: randomUUID(),
  };
  const result = await agent.post("/api/auth/register").send(data).expect(201);
  users.push(result.body.user.id);
  await agent.post("/api/auth/login").send(data).expect(200);
  return agent;
}
const base = "/api/classes";
try {
  const [a, b, c] = await Promise.all([account(), account(), account()]);
  const { classroom, code } = (
    await a.post(base).send({ name: "Temporary role test" }).expect(201)
  ).body;
  rooms.push(classroom.id);
  const room = base + "/" + classroom.id;
  const path = room + "/deadlines";
  const data = {
    title: "Lab 4",
    subject: "DBMS",
    category: "LAB",
    dueDate: "2030-01-15T11:30:00.000Z",
  };
  await c.get(path).expect(404);
  for (const x of [b, c])
    await x
      .post(base + "/join")
      .send({ code })
      .expect(201);
  const me = (await b.get(room + "/members")).body.members.find((m) => m.self);
  await a
    .post(room + "/members/" + me.id + "/promote")
    .send({})
    .expect(204);
  await c.post(path).send(data).expect(403);
  await a
    .post(path)
    .send({ ...data, dueDate: "invalid" })
    .expect(400);
  const item = (await a.post(path).send(data).expect(201)).body;
  const edit = path + "/" + item.id + "/edit",
    cancel = path + "/" + item.id + "/cancel";
  const change = {
    ...data,
    reason: "Faculty extension",
    version: 1,
    dueDate: "2030-01-18T11:30:00.000Z",
  };
  await c.post(edit).send(change).expect(403);
  await c.post(cancel).send(change).expect(403);
  const other = (await a.post(base).send({ name: "Second test class" })).body
    .classroom.id;
  rooms.push(other);
  await a
    .post(base + "/" + other + "/deadlines/" + item.id + "/edit")
    .send(change)
    .expect(404);
  const pair = await Promise.all([a, b].map((x) => x.post(edit).send(change)));
  assert.deepEqual(pair.map((x) => x.status).sort(), [200, 409]);
  await b
    .post(edit)
    .send({ ...change, version: 2, title: "Lab 4 revised" })
    .expect(200);
  await a
    .post(cancel)
    .send({ version: 3, reason: "Class cancelled" })
    .expect(200);
  await a
    .post(edit)
    .send({ ...change, version: 4 })
    .expect(409);
  const saved = (await c.get(path).expect(200)).body;
  assert.equal(saved.canManage, false);
  assert.equal(saved.deadlines[0].status, "CANCELLED");
  assert.deepEqual(
    saved.deadlines[0].history.map((x) => x.version),
    [4, 3, 2],
  );
  console.log(
    "PASS: permissions, isolation, date validation, concurrent edits, history and cancellation",
  );
} finally {
  try {
    const classroomId = { in: rooms };
    await prisma.$transaction([
      prisma.deadlineHistory.deleteMany({
        where: { deadline: { classroomId } },
      }),
      prisma.deadline.deleteMany({ where: { classroomId } }),
      prisma.membership.deleteMany({ where: { classroomId } }),
      prisma.classroom.deleteMany({ where: { id: classroomId } }),
      prisma.user.deleteMany({ where: { id: { in: users } } }),
    ]);
  } finally {
    await prisma.$disconnect();
  }
}
