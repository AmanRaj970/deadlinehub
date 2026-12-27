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
  const url = base + "/notifications";
  const list = async (agent) => (await agent.get(url).expect(200)).body.items;
  const read = (agent, keys) => agent.post(url + "/read").send({ keys });
  await request(app).get(url).expect(401);
  await b
    .post(base + "/join")
    .send({ code })
    .expect(201);
  const fields = {
    title: "Review",
    subject: "DBMS",
    category: "LAB",
    dueDate: new Date(Date.now() + 3600000).toISOString(),
  };
  const item = (
    await a
      .post(room + "/deadlines")
      .send(fields)
      .expect(201)
  ).body;
  const path = room + "/deadlines/" + item.id;
  const first = await list(b);
  assert.deepEqual(first.map((e) => e.kind).sort(), [
    "Due soon",
    "New deadline",
  ]);
  assert.deepEqual(await list(c), []);
  const keys = first.map((e) => e.key);
  await read(c, keys).expect(409);
  await read(b, []).expect(400);
  await read(b, keys.slice(0, 1)).expect(204);
  await read(b, keys.slice(0, 1)).expect(204);
  assert.equal((await list(b)).filter((e) => e.read).length, 1);
  await read(b, keys).expect(204);
  assert.ok((await list(b)).every((e) => e.read));
  assert.ok((await list(a)).every((e) => !e.read));
  await b
    .post(path + "/progress")
    .send({ completed: true })
    .expect(200);
  assert.deepEqual(
    (await list(b)).map((e) => e.kind),
    ["New deadline"],
  );
  assert.equal((await list(a)).length, 2);
  await b
    .post(path + "/progress")
    .send({ completed: false })
    .expect(200);
  await a
    .post(path + "/edit")
    .send({
      ...fields,
      version: 1,
      reason: "Postponed",
      dueDate: new Date(Date.now() + 2 * 86400000).toISOString(),
    })
    .expect(200);
  assert.deepEqual(
    (await list(b)).filter((e) => !e.read).map((e) => e.kind),
    ["Updated"],
  );
  await a
    .post(path + "/edit")
    .send({ ...fields, version: 2, reason: "Rescheduled" })
    .expect(200);
  assert.ok((await list(b)).some((e) => e.kind === "Due soon"));
  await a
    .post(path + "/cancel")
    .send({ version: 3, reason: "Cancelled" })
    .expect(200);
  const last = await list(b);
  assert.equal(last.length, 4);
  assert.ok(last.some((e) => e.kind === "Cancelled"));
  assert.ok(last.every((e) => e.kind !== "Due soon"));
  await b
    .post(room + "/leave")
    .send({})
    .expect(204);
  assert.deepEqual(await list(b), []);
  await read(b, keys).expect(409);
  console.log(
    "PASS - notifications, privacy, read status, reminders and membership",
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
