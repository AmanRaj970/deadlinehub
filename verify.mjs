import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL(".", import.meta.url));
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
  "server.js",
  "auth/index.js",
  "classroom-access.js",
  "classrooms.js",
  "deadlines.js",
  "progress.js",
  "notifications.js",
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
    "notification API on development database",
    "scripts/check-notifications.js",
  );
} else {
  console.log(
    "Notification database tests skipped. Use --integration on a development database.",
  );
}
console.log("\nPASS - DeadlineHub Phase 13 checks completed");
