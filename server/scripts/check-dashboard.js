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
  const feed = async (x) => (await x.get(dashboard).expect(200)).body.rooms;
  assert.equal((await feed(a)).length, 2);
  const list = await feed(b);
  assert.deepEqual(
    list.map((x) => x.id),
    [classroom.id],
  );
  assert.equal(list[0].deadlines.length, 1);
  assert.equal(list[0].inviteCodeHash, undefined);
  assert.deepEqual(await feed(c), []);
  await b
    .post(room + "/leave")
    .send({})
    .expect(204);
  assert.deepEqual(await feed(b), []);
  console.log("PASS: authentication, dashboard membership and loss of access");
} finally {
  try {
    const classroomId = { in: rooms };
    await prisma.$transaction([
      prisma.deadline.deleteMany({ where: { classroomId } }),
      prisma.membership.deleteMany({ where: { classroomId } }),
      prisma.classroom.deleteMany({ where: { id: { in: rooms } } }),
      prisma.user.deleteMany({ where: { id: { in: users } } }),
    ]);
  } finally {
    await prisma.$disconnect();
  }
}
