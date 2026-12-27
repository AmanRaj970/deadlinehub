import { prisma } from "./src/db.js";
const hour = 3600000;
const format = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  dateStyle: "medium",
  timeStyle: "short",
});
const select = { emailDay: true, emailHour: true };
export function mountReminders(router, limit) {
  router.get("/email-settings", async (req, res) => {
    res.json(
      await prisma.user.findUniqueOrThrow({
        where: { id: req.user.id },
        select,
      }),
    );
  });
  router.post("/email-settings", limit, async (req, res) => {
    const { emailDay, emailHour } = req.body ?? {};
    if (
      typeof emailDay !== "boolean" ||
      typeof emailHour !== "boolean" ||
      Object.keys(req.body).length !== 2
    )
      return res
        .status(400)
        .json({ error: "Choose both reminder preferences." });
    res.json(
      await prisma.user.update({
        where: { id: req.user.id },
        data: { emailDay, emailHour },
        select,
      }),
    );
  });
}

export function windowFor(ms, user) {
  if (ms <= 0 || ms > 24 * hour) return 0;
  if (ms <= hour) return user.emailHour ? 1 : 0;
  return user.emailDay ? 24 : 0;
}

export function transport(env, request = fetch) {
  const channel = env.REMINDER_MODE || "preview";
  if (channel === "preview")
    return {
      channel,
      allowed: () => true,
      send: async (message) => {
        console.log("[PREVIEW ONLY]", message.subject, "\n" + message.text);
      },
    };
  const allowed = new Set(
    (env.REMINDER_ALLOWLIST || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
  if (
    channel !== "live" ||
    !env.RESEND_API_KEY ||
    !env.REMINDER_FROM ||
    !allowed.size
  )
    throw Error(
      "Check REMINDER_MODE, RESEND_API_KEY, REMINDER_FROM and REMINDER_ALLOWLIST.",
    );
  return {
    channel,
    allowed: (email) => allowed.has(email.toLowerCase()),
    async send(message, key) {
      if (message.to.length !== 1 || !allowed.has(message.to[0].toLowerCase()))
        throw Error("Recipient unavailable");
      const result = await request("https://api.resend.com/emails", {
        method: "POST",
        signal: AbortSignal.timeout(12000),
        headers: {
          Authorization: "Bearer " + env.RESEND_API_KEY,
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        body: JSON.stringify({ ...message, from: env.REMINDER_FROM }),
      });
      if (!result.ok || !(await result.json()).id)
        throw Error("Email provider did not accept message");
    },
  };
}

// One reservation per user, task, due time, reminder window and delivery mode.
async function reserve(key, now) {
  const retryAt = new Date(now + 300000);
  const inserted = await prisma.reminderDelivery.createMany({
    data: [{ ...key, retryAt }],
    skipDuplicates: true,
  });
  if (inserted.count) return true;
  const retry = await prisma.reminderDelivery.updateMany({
    where: { ...key, sentAt: null, retryAt: { lte: new Date(now) } },
    data: { retryAt },
  });
  return retry.count === 1;
}
export async function runReminders(mail, clock = Date.now, onlyUser) {
  const start = clock();
  const members = await prisma.membership.findMany({
    where: {
      ...(onlyUser ? { userId: onlyUser } : {}),
      user: { OR: [{ emailDay: true }, { emailHour: true }] },
    },
    select: {
      id: true,
      userId: true,
      user: { select: { email: true, ...select } },
      classroom: {
        select: {
          deadlines: {
            where: {
              status: "ACTIVE",
              dueDate: {
                gt: new Date(start),
                lte: new Date(start + 24 * hour),
              },
            },
            select: { id: true, dueDate: true },
          },
        },
      },
    },
  });
  const stats = { accepted: 0, failed: 0 };
  for (const member of members) {
    if (!mail.allowed(member.user.email)) continue;
    for (const task of member.classroom.deadlines) {
      const { userId } = member;
      const hours = windowFor(+task.dueDate - clock(), member.user);
      if (!hours) continue;
      const key = {
        userId,
        deadlineId: task.id,
        dueDate: task.dueDate,
        hours,
        channel: mail.channel,
      };
      if (!(await reserve(key, clock()))) continue;
      const where = { userId_deadlineId_dueDate_hours_channel: key };
      // Recheck eligibility after claiming and before contacting the provider.
      const current = await prisma.deadline.findFirst({
        where: {
          id: task.id,
          dueDate: task.dueDate,
          status: "ACTIVE",
          progress: { none: { userId, completedAt: { not: null } } },
          classroom: {
            memberships: {
              some: {
                id: member.id,
                userId,
                user: {
                  email: member.user.email,
                  ...(hours === 1 ? { emailHour: true } : { emailDay: true }),
                },
              },
            },
          },
        },
        select: { title: true, classroom: { select: { name: true } } },
      });
      if (
        !current ||
        windowFor(+task.dueDate - clock(), member.user) !== hours
      ) {
        await prisma.reminderDelivery.delete({ where });
        continue;
      }
      const message = {
        to: [member.user.email],
        subject:
          "DeadlineHub · Due within " +
          hours +
          (hours === 1 ? " hour" : " hours"),
        text: [
          current.title,
          current.classroom.name,
          "Due " + format.format(task.dueDate) + " IST",
          "Open DeadlineHub to review this task. Manage email reminders in Notifications.",
        ].join("\n"),
      };
      try {
        await mail.send(
          message,
          ["dh", userId, task.id, +task.dueDate, hours].join("-"),
        );
        await prisma.reminderDelivery.update({
          where,
          data: { sentAt: new Date(clock()) },
        });
        stats.accepted++;
      } catch {
        stats.failed++;
        console.error(
          "Reminder failed. Eligible messages retry after five minutes.",
        );
      }
    }
  }
  return stats;
}
