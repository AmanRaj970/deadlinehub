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
  const post = (client, suffix) => client.post(room + suffix).send({});
  await post(a, "/leave").expect(409);
  for (const agent of [b, c])
    await agent
      .post(base + "/join")
      .send({ code })
      .expect(201);
  const self = async (agent) =>
    (await agent.get(room + "/members").expect(200)).body.members.find(
      (m) => m.self,
    ).id;
  const student = "/members/" + (await self(b));
  const other = "/members/" + (await self(c));
  await post(b, student + "/promote").expect(403);
  await post(b, other + "/remove").expect(403);
  await post(b, "/leave").expect(204);
  await b.get(room + "/members").expect(404);
  await b
    .post(base + "/join")
    .send({ code })
    .expect(201);
  await post(a, student + "/promote").expect(404);
  const owner = "/members/" + (await self(a)),
    admin = "/members/" + (await self(b));
  assert.equal((await a.get(base)).body.classes[0].role, "OWNER");
  await post(a, admin + "/promote").expect(204);
  for (const op of ["demote", "remove", "promote"])
    await post(b, owner + "/" + op).expect(403);
  await post(b, other + "/promote").expect(403);
  await post(a, other + "/promote").expect(204);
  await post(b, other + "/remove").expect(403);
  await post(b, other + "/demote").expect(403);
  await post(a, admin + "/demote").expect(204);
  await post(b, "/invite").expect(403);
  await post(a, other + "/remove").expect(204);
  await c
    .post(base + "/join")
    .send({ code })
    .expect(404);
  await post(a, admin + "/promote").expect(204);
  const replies = await Promise.all([post(a, "/leave"), post(b, "/leave")]);
  assert.deepEqual(replies.map((r) => r.status).sort(), [204, 409]);
  assert.equal(
    await prisma.membership.count({
      where: { classroomId: classroom.id, role: "ADMIN" },
    }),
    1,
  );
  console.log(
    "PASS: owner protection, admin demotion, admin removal, role checks, leave, removal, invite invalidation, promotion and simultaneous departures",
  );
} finally {
  try {
    await prisma.$transaction([
      prisma.membership.deleteMany({ where: { classroomId: { in: rooms } } }),
      prisma.classroom.deleteMany({ where: { id: { in: rooms } } }),
      prisma.user.deleteMany({ where: { id: { in: users } } }),
    ]);
  } finally {
    await prisma.$disconnect();
  }
}
