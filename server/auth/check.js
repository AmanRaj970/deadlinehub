import "dotenv/config";
import express from "express";
import request from "supertest";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { prisma } from "../src/db.js";
if (process.env.NODE_ENV === "production") throw Error("Use a development database.");
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = randomUUID() + randomUUID();
const { mountAuth } = await import("./index.js");
const app = express();
app.use(express.json());
mountAuth(app);
const agent = request.agent(app);
const path = "/api/auth/";
const data = { name: "Demo", email: randomUUID()+"@example.invalid", password: randomUUID() };
let id;
try {
  await agent.get(path+"me").expect(401);
  await agent.post(path+"register").send({...data,password:"short"}).expect(400);
  await agent.post(path+"register").set("Origin","https://example.invalid").send(data).expect(403);
  const created = await agent.post(path+"register").send(data).expect(201);
  id = created.body.user.id;
  assert.deepEqual(Object.keys(created.body.user).sort(), ["email","id","name"]);
  const row = await prisma.user.findUniqueOrThrow({where:{id}});
  assert.notEqual(row.passwordHash, data.password);
  await agent.post(path+"register").send({...data,email:data.email.toUpperCase()}).expect(409);
  await agent.post(path+"login").send({...data,password:randomUUID()}).expect(401);
  const login = await agent.post(path+"login").send(data).expect(200);
  assert.match(login.headers["set-cookie"][0], /HttpOnly/);
  const me = await agent.get(path+"me").expect(200);
  assert.deepEqual(me.body, created.body);
  await agent.post(path+"logout").send({}).expect(204);
  await agent.get(path+"me").expect(401);
  console.log("PASS: registration, duplicate email, validation, origin, login, protected profile and logout");
} finally {
  try { if (id) await prisma.user.delete({where:{id}}); }
  finally { await prisma.$disconnect(); }
}
