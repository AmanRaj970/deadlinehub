// Exercise production configuration in this process only, using a development DB.
import "dotenv/config";
import request from "supertest";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
if (process.env.NODE_ENV === "production")
  throw Error("Use a development database.");
const origin = "https://deadlinehub.example";
process.env.APP_ORIGIN = origin;
process.env.NODE_ENV = "production";
process.env.JWT_SECRET = randomUUID() + randomUUID();
const { createApp, originFor } = await import("../app.js");
const { prisma } = await import("../src/db.js");
const api = request(createApp());
const body = {
  email: randomUUID() + "@example.invalid",
  password: randomUUID(),
  name: "Test",
};
let id;
try {
  assert.throws(() => originFor({ NODE_ENV: "production" }));
  assert.throws(() =>
    originFor({ NODE_ENV: "production", APP_ORIGIN: "http://example.com" }),
  );
  await api.get("/dashboard").expect(200).expect("Content-Type", /html/);
  await api.get("/api/missing").expect(404).expect("Content-Type", /json/);
  const health = await api.get("/api/health/db").expect(200);
  assert.equal(health.headers["x-powered-by"], undefined);
  assert.equal(health.headers["cache-control"], "no-store");
  assert.equal(health.headers["x-frame-options"], "DENY");
  await api
    .post("/api/auth/login")
    .set("Origin", "https://elsewhere.invalid")
    .send({})
    .expect(403);
  await api
    .post("/api/auth/login")
    .type("json")
    .send("{")
    .expect(400, { error: "Invalid request body." });
  await api
    .post("/api/auth/login")
    .send({ data: "z".repeat(66000) })
    .expect(413);
  const registration = await api
    .post("/api/auth/register")
    .set("Origin", origin)
    .send(body)
    .expect(201);
  id = registration.body.user.id;
  const login = await api
    .post("/api/auth/login")
    .set("Origin", origin)
    .send(body)
    .expect(200);
  const cookie = login.headers["set-cookie"][0];
  for (const flag of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/api"])
    assert.ok(cookie.includes(flag));
  await api
    .get("/api/classes/overview")
    .set("Cookie", cookie.split(";")[0])
    .set("Origin", origin)
    .expect(200);
  await api
    .post("/api/classes/email-settings")
    .set("Cookie", cookie.split(";")[0])
    .set("Origin", origin)
    .send({ emailDay: false, emailHour: false })
    .expect(200);
  console.log(
    "PASS - production routing, origins, cookies, request limits and JSON errors",
  );
} finally {
  if (id) await prisma.user.delete({ where: { id } });
  await prisma.$disconnect();
}
