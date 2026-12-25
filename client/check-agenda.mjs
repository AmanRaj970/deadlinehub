import { agenda, day, add } from "./src/agenda.js";
import assert from "node:assert/strict";
const now = Date.parse("2026-12-31T18:29:00Z");
const deadlines = [-1, 0, 1000, 60000, 70000].map((delta, i) => ({
  dueDate: new Date(now + delta).toISOString(),
  status: i === 4 ? "CANCELLED" : "ACTIVE",
  version: i === 4 ? 2 : 1,
}));
const result = agenda([{ id: "a", name: "Class A", deadlines }], now);
assert.equal(result.today, "2026-12-31");
assert.equal(day(now + 60000), "2027-01-01");
assert.equal(add("2028-02-28", 1), "2028-02-29");
assert.deepEqual(
  [
    result.active.length,
    result.todayRows.length,
    result.future.length,
    result.past.length,
    result.updates.length,
  ],
  [4, 1, 1, 2, 1],
);
console.log(
  "PASS: IST midnight, leap day, overdue, cancellations and revisions",
);
const tracked = deadlines.map((d, i) => ({
  ...d,
  completedAt: [0, 2, 4].includes(i) ? new Date(now).toISOString() : null,
}));
const mine = agenda([{ id: "a", name: "Test", deadlines: tracked }], now);
assert.deepEqual(
  [
    mine.active.length,
    mine.completed.length,
    mine.pending.length,
    mine.percent,
    mine.past.length,
    mine.todayRows.length,
    mine.future.length,
  ],
  [4, 2, 2, 50, 1, 0, 1],
);
assert.equal(agenda([], now).percent, 0);
console.log("PASS: personal totals, cancelled exclusion and empty dashboard");
