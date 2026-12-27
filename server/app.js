import "dotenv/config";
import express from "express";
import cors from "cors";
import { rateLimit } from "express-rate-limit";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { mountAuth } from "./auth/index.js";
import classrooms from "./classrooms.js";
import { databaseHealth } from "./src/db-health.js";

export function originFor(env) {
  const production = env.NODE_ENV === "production";
  const value = env.APP_ORIGIN || (production ? "" : "http://localhost:5173");
  let url;
  try {
    url = new URL(value);
  } catch {
    throw Error("Set APP_ORIGIN to your site origin.");
  }
  if (
    url.origin !== value ||
    !["https:", "http:"].includes(url.protocol) ||
    (production && url.protocol !== "https:")
  )
    throw Error(
      "APP_ORIGIN must be a bare origin without a trailing slash. Production requires HTTPS.",
    );
  return value;
}

export function createApp() {
  const app = express();
  const prod = process.env.NODE_ENV === "production";
  const origin = originFor(process.env);
  app.locals.webOrigin = origin;
  app.disable("x-powered-by");
  // Enable only for a verified single reverse proxy that overwrites forwarded headers.
  if (process.env.TRUST_ONE_PROXY === "true") app.set("trust proxy", 1);
  app.use((req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "DENY",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
      "Content-Security-Policy":
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    });
    if (prod) res.set("Strict-Transport-Security", "max-age=86400");
    next();
  });
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (req.get("Origin") && req.get("Origin") !== origin)
      return res.status(403).json({ error: "Site origin not allowed." });
    next();
  });
  app.use(
    "/api",
    cors({ origin, credentials: true, methods: ["GET", "POST", "OPTIONS"] }),
  );
  app.get("/api/health", (_req, res) =>
    res.json({ success: true, message: "DeadlineHub API is running" }),
  );
  app.use(
    "/api",
    rateLimit({
      windowMs: 60000,
      limit: 180,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: "Too many requests. Please try again shortly." },
    }),
  );
  app.use("/api", express.json({ limit: "64kb" }));
  mountAuth(app, origin);
  app.use("/api/classes", classrooms);
  app.get("/api/health/db", databaseHealth);
  app.use("/api", (_req, res) =>
    res.status(404).json({ error: "API route not found." }),
  );
  if (prod) {
    const root = fileURLToPath(new URL("../client/dist/", import.meta.url));
    const index = join(root, "index.html");
    if (!existsSync(index))
      throw Error("Run npm run build in client before starting production.");
    app.use(express.static(root, { index: false }));
    app.get(
      ["/", "/login", "/register", "/dashboard", "/classrooms"],
      (_req, res) => {
        res.set("Cache-Control", "no-cache");
        res.sendFile(index);
      },
    );
  }
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = [400, 413, 415].includes(err.status) ? err.status : 500;
    const messages = {
      400: "Invalid request body.",
      413: "Request is too large.",
      415: "Unsupported content type.",
      500: "Request failed. Please try again.",
    };
    res.status(status).json({ error: messages[status] });
  });
  return app;
}
