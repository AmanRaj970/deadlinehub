import "dotenv/config";
import { prisma } from "./src/db.js";
import { runReminders, transport } from "./reminders.js";

const once = process.argv.includes("--once");
const mail = transport(
  process.argv.includes("--preview")
    ? { REMINDER_MODE: "preview" }
    : process.env,
);
console.log("Reminder mode:", mail.channel);
async function tick() {
  try {
    const stats = await runReminders(mail);
    console.log("Reminder cycle", stats);
    if (once && stats.failed) process.exitCode = 1;
  } catch (e) {
    console.error(
      "Reminder cycle failed. Check database setup.",
      e.code || e.name,
    );
    if (once) process.exitCode = 1;
  } finally {
    if (once) await prisma.$disconnect();
    else setTimeout(tick, 60000);
  }
}
await tick();
