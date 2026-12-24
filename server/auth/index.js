import "dotenv/config";
import express from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import { prisma } from "../src/db.js";

const key = process.env.JWT_SECRET;
if (!key || Buffer.byteLength(key) < 32) throw Error("Set a random JWT_SECRET in server/.env (32 bytes or longer)");
const cookie = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api" };
const fields = { id: true, name: true, email: true };
const issuer = "deadlinehub";
const audience = "deadlinehub-api";
const dummyHash = await bcrypt.hash("unused-login-placeholder", 12);
const denied = res => res.status(401).json({ error: "Please log in again." });

export async function requireUser(req, res, next) {
  let claims;
  try {
    claims = jwt.verify(req.cookies?.dh_session, key, { algorithms: ["HS256"], issuer, audience });
  } catch {
    return denied(res);
  }
  if (typeof claims.sub !== "string") return denied(res);
  req.user = await prisma.user.findUnique({ where: { id: claims.sub }, select: fields });
  if (!req.user) return denied(res);
  next();
}

function credentials(req, res, next) {
  const { email, password } = req.body ?? {};
  const address = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (address.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) ||
      typeof password !== "string" || [...password].length < 15 || Buffer.byteLength(password) > 72) {
    return res.status(400).json({ error: "Use a valid email and a password of at least 15 characters and at most 72 UTF-8 bytes." });
  }
  req.credentials = { email: address, password };
  next();
}

export function mountAuth(app, origin = "http://localhost:5173") {
  const router = express.Router();
  app.use("/api", cookieParser());
  router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (req.method === "POST") {
      if (req.get("Origin") && req.get("Origin") !== origin) return res.sendStatus(403);
      if (!req.is("application/json")) return res.sendStatus(415);
    }
    next();
  });
  const limit = rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: true, legacyHeaders: false });
  router.post("/register", limit, credentials, async (req, res) => {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    if (!name || name.length > 100) return res.status(400).json({ error: "Name must contain 1–100 characters." });
    const { email, password } = req.credentials;
    const passwordHash = await bcrypt.hash(password, 12);
    try {
      const user = await prisma.user.create({ data: { email, name, passwordHash }, select: fields });
      res.status(201).json({ user });
    } catch (err) {
      if (err.code === "P2002") return res.status(409).json({ error: "Email already registered." });
      throw err;
    }
  });
  router.post("/login", limit, credentials, async (req, res) => {
    const { email, password } = req.credentials;
    const record = await prisma.user.findUnique({ where: { email }, select: { ...fields, passwordHash: true } });
    const valid = await bcrypt.compare(password, record?.passwordHash ?? dummyHash);
    if (!record || !valid) return res.status(401).json({ error: "Invalid email or password." });
    const { id, name } = record;
    const token = jwt.sign({}, key, { subject: id, issuer, audience, algorithm: "HS256", expiresIn: "15m" });
    res.cookie("dh_session", token, { ...cookie, maxAge: 900_000 }).json({ user: { id, name, email } });
  });
  router.get("/me", requireUser, (req, res) => res.json({ user: req.user }));
  router.post("/logout", (req, res) => res.clearCookie("dh_session", cookie).sendStatus(204));
  router.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    res.status(500).json({ error: "Authentication service unavailable." });
  });
  app.use("/api/auth", router);
}
