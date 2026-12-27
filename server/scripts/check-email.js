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
import { runReminders, windowFor, transport } from "../reminders.js";
const base = "/api/classes";
const settings = base + "/email-settings";
try {
  const a = await account(),
    b = await account();
  const { classroom, code } = (
    await a.post(base).send({ name: "Example class" }).expect(201)
  ).body;
  rooms.push(classroom.id);
  await b
    .post(base + "/join")
    .send({ code })
    .expect(201);
  await request(app).get(settings).expect(401);
  const on = { emailDay: true, emailHour: true };
  await b
    .post(settings)
    .send({ ...on, userId: users[0] })
    .expect(400);
  await b.post(settings).send(on).expect(200);
  assert.deepEqual((await b.get(settings)).body, on);
  assert.deepEqual((await a.get(settings)).body, {
    emailDay: false,
    emailHour: false,
  });
  const hour = 3600000,
    start = Date.now();
  assert.deepEqual(
    [0, 1, hour, hour + 1, 24 * hour, 24 * hour + 1].map((x) =>
      windowFor(x, on),
    ),
    [0, 1, 1, 24, 24, 0],
  );
  const url = base + "/" + classroom.id + "/deadlines";
  const fields = {
    title: "Demo",
    subject: "IT",
    category: "EXAM",
    dueDate: new Date(start + 23 * hour).toISOString(),
  };
  const create = async () =>
    (await a.post(url).send(fields).expect(201)).body.id;
  const id = await create(),
    done = await create(),
    cancelled = await create();
  await b
    .post(url + "/" + done + "/progress")
    .send({ completed: true })
    .expect(200);
  await a
    .post(url + "/" + cancelled + "/cancel")
    .send({ version: 1, reason: "test" })
    .expect(200);
  const calls = [];
  const email = (await prisma.user.findUnique({ where: { id: users[1] } }))
    .email;
  const fake = transport(
    {
      REMINDER_MODE: "live",
      RESEND_API_KEY: "test",
      REMINDER_FROM: "sender@example.invalid",
      REMINDER_ALLOWLIST: email,
    },
    async (_url, options) => {
      const body = JSON.parse(options.body);
      assert.deepEqual(body.to, [email]);
      calls.push(options.headers["Idempotency-Key"]);
      return { ok: true, json: async () => ({ id: "mock" }) };
    },
  );
  assert.equal(transport({}).channel, "preview");
  assert.equal(fake.allowed("other@example.invalid"), false);
  const run = (ms = 0, mail = fake) =>
    runReminders(mail, () => start + ms, users[1]);
  const preview = transport({});
  assert.equal((await run(0, preview)).accepted, 1);
  assert.equal((await run(0, preview)).accepted, 0);
  await Promise.all([run(), run()]);
  assert.equal(calls.length, 1);
  assert.equal((await run()).accepted, 0);
  assert.equal((await run(22 * hour)).accepted, 1);
  assert.equal(new Set(calls).size, 2);
  await a
    .post(url + "/" + id + "/edit")
    .send({
      ...fields,
      dueDate: new Date(start + 24 * hour).toISOString(),
      version: 1,
      reason: "Moved",
    })
    .expect(200);
  assert.equal((await run(22 * hour)).accepted, 1);
  await b
    .post(settings)
    .send({ emailDay: false, emailHour: false })
    .expect(200);
  assert.equal((await run(23 * hour)).accepted, 0);
  await b.post(settings).send(on).expect(200);
  await b
    .post(base + "/" + classroom.id + "/leave")
    .send({})
    .expect(204);
  assert.equal((await run(23 * hour)).accepted, 0);
  console.log(
    "PASS - email preferences, timing, duplicate protection, completion, cancellation and membership",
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
