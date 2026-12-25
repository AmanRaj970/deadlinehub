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
  const dashboard = base + "/overview";
  await request(app).get(dashboard).expect(401);
  const second = (
    await a.post(base).send({ name: "Different class" }).expect(201)
  ).body;
  rooms.push(second.classroom.id);
  await b
    .post(base + "/join")
    .send({ code })
    .expect(201);
  for (const id of rooms)
    await a
      .post(base + "/" + id + "/deadlines")
      .send({
        title: "Test",
        subject: "Maths",
        category: "EXAM",
        dueDate: "2030-01-01T00:00:00.000Z",
      })
      .expect(201);
  const list = async (agent) =>
    (await agent.get(room + "/deadlines").expect(200)).body.deadlines[0];
  const feed = async (agent) =>
    (await agent.get(dashboard).expect(200)).body.rooms.find(
      (r) => r.id === classroom.id,
    ).deadlines[0];
  const item = await list(b);
  const path = room + "/deadlines/" + item.id;
  const url = path + "/progress";
  const mark = (agent, completed) => agent.post(url).send({ completed });
  await request(app).post(url).send({ completed: true }).expect(401);
  await mark(c, true).expect(404);
  await b.post(url).send({ completed: true, userId: users[0] }).expect(400);
  await mark(b, "false").expect(400);
  await a
    .post(
      base + "/" + second.classroom.id + "/deadlines/" + item.id + "/progress",
    )
    .send({ completed: true })
    .expect(404);
  const [first, again] = await Promise.all([
    mark(b, true).expect(200),
    mark(b, true).expect(200),
  ]);
  assert.ok(first.body.completedAt);
  assert.equal(first.body.completedAt, again.body.completedAt);
  const count = () => prisma.progress.count({ where: { deadlineId: item.id } });
  assert.equal(await count(), 1);
  for (const read of [list, feed]) {
    assert.equal((await read(a)).completedAt, null);
    assert.equal((await read(a)).progress, undefined);
    assert.equal((await read(b)).completedAt, first.body.completedAt);
  }
  await a
    .post(path + "/edit")
    .send({ ...item, reason: "Extension", dueDate: "2030-01-02T00:00:00.000Z" })
    .expect(200);
  assert.equal((await list(b)).completedAt, first.body.completedAt);
  await mark(a, true).expect(200);
  await mark(b, false).expect(200);
  await mark(b, false).expect(200);
  assert.equal((await feed(b)).completedAt, null);
  assert.ok((await feed(a)).completedAt);
  await a
    .post(path + "/cancel")
    .send({ version: 2, reason: "Cancelled" })
    .expect(200);
  await mark(b, true).expect(409);
  await b
    .post(room + "/leave")
    .send({})
    .expect(204);
  await mark(b, true).expect(404);
  console.log(
    "PASS: privacy, retries, undo, membership, extension and cancellation",
  );
} finally {
  try {
    const classroomId = { in: rooms };
    await prisma.$transaction([
      prisma.progress.deleteMany({ where: { deadline: { classroomId } } }),
      prisma.deadlineHistory.deleteMany({
        where: { deadline: { classroomId } },
      }),
      prisma.deadline.deleteMany({ where: { classroomId } }),
      prisma.membership.deleteMany({ where: { classroomId } }),
      prisma.classroom.deleteMany({ where: { id: { in: rooms } } }),
      prisma.user.deleteMany({ where: { id: { in: users } } }),
    ]);
  } finally {
    await prisma.$disconnect();
  }
}
