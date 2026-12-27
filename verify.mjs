import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL(".", import.meta.url));
const files = [
  "client/src/apiUrl.js",
  "client/src/useSession.js",
  "client/src/useInbox.js",
  "server/app.js",
  "server/scripts/check-production.js",
  "server/auth/check.js",
  "server/scripts/check-roles.js",
  "server/scripts/check-deadlines.js",
  "server/scripts/check-progress.js",
  "client/check-agenda.mjs",
  "client/check-search.mjs",
  "client/check-phase12.mjs",
  "client/src/Notifications.jsx",
  "client/src/notifications.css",
  "server/scripts/check-notifications.js",
  "server/scripts/check-email.js",
  "server/reminders.js",
  "server/reminder-worker.js",
  "server/classrooms.js",
  "server/prisma/schema.prisma",
  "server/prisma/migrations/20261228020000_email_reminders/migration.sql",
];
const missing = files.filter((file) => !existsSync(root + file));
if (missing.length) {
  console.error(
    "Missing files. Copy these paths from the corresponding phase ZIP:",
    missing,
  );
  process.exit(1);
}
for (const [file, token] of [
  ["client/src/Notifications.jsx", "EmailSettings"],
  ["client/src/session.jsx", "./useSession"],
  ["client/src/App.jsx", "./useSession"],
  ["client/src/Classrooms.jsx", "./apiUrl"],
  ["client/src/Completion.jsx", "./apiUrl"],
  ["client/src/Dashboard.jsx", "./useInbox"],
  ["client/src/Deadlines.jsx", "setNow"],
  ["server/server.js", "createApp"],
  ["server/classrooms.js", "webOrigin"],
  ["client/src/notifications.css", "mailSettings"],
  ["server/classrooms.js", "mountReminders"],
  ["server/prisma/schema.prisma", "model ReminderDelivery"],
]) {
  if (!readFileSync(root + file, "utf8").includes(token)) {
    console.error("Phase 15 change missing in", file);
    process.exit(1);
  }
}
console.log("PASS - required files found");
if (process.argv.includes("--files")) process.exit(0);
const win = process.platform === "win32";
function run(directory, name, ...args) {
  console.log("\nChecking " + name);
  const npm = args[0] === "npm";
  const executable = npm ? (win ? "cmd.exe" : "npm") : process.execPath;
  const params = npm ? (win ? ["/d", "/c", ...args] : args.slice(1)) : args;
  const result = spawnSync(executable, params, {
    cwd: root + directory,
    stdio: "inherit",
  });
  if (result.error || result.status !== 0) {
    console.error("FAIL - " + name, result.error?.message || "");
    process.exit(1);
  }
}
run("client", "agenda", "check-agenda.mjs");
run("client", "search", "check-search.mjs");
run("client", "regression tests", "check-phase12.mjs");
run("client", "lint", "npm", "run", "lint", "--", "src", "check-phase12.mjs");
run("client", "production build", "npm", "run", "build");
for (const file of [
  "app.js",
  "server.js",
  "auth/index.js",
  "classroom-access.js",
  "classrooms.js",
  "deadlines.js",
  "progress.js",
  "notifications.js",
  "reminders.js",
  "reminder-worker.js",
]) {
  run("server", file, "--check", file);
}
run(
  "server",
  "Prisma schema",
  "node_modules/prisma/build/index.js",
  "validate",
);
if (process.argv.includes("--integration")) {
  run(
    "server",
    "production setup on development database",
    "scripts/check-production.js",
  );
  run("server", "authentication", "auth/check.js");
  for (const name of ["roles", "deadlines", "progress"])
    run("server", name, "scripts/check-" + name + ".js");
  run(
    "server",
    "notification API on development database",
    "scripts/check-notifications.js",
  );
  run("server", "email reminders with mock delivery", "scripts/check-email.js");
} else {
  console.log(
    "Database tests skipped. Use --integration on a development database.",
  );
}
console.log("\nPASS - DeadlineHub Phase 15 checks completed");
