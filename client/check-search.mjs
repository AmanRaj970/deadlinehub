import assert from "node:assert/strict";
import { agenda } from "./src/agenda.js";
import { defaults, findDeadlines } from "./src/searchFilters.js";
const now = Date.parse("2026-12-28T05:00:00Z");
const task = (id, title, dueDate, extra = {}) => ({
  id,
  title,
  subject: "DBMS",
  category: "LAB",
  status: "ACTIVE",
  dueDate,
  updatedAt: dueDate,
  ...extra,
});
const rooms = [
  {
    id: "1",
    name: "IT Semester 5",
    deadlines: [
      task("a", "Quiz 10", "2026-12-27T18:30:00Z"),
      task("b", "Quiz 2", "2026-12-28T18:29:59Z"),
      task("c", "SQL joins", "2026-12-28T18:30:00Z", {
        completedAt: "2026-12-28T04:00:00Z",
      }),
      task("d", "Cancelled", "2026-12-29T00:00:00Z", { status: "CANCELLED" }),
    ],
  },
  {
    id: "2",
    name: "IT Semester 5",
    deadlines: [
      task("e", "Sorting", "2027-01-03T18:29:59Z", {
        subject: "DSA",
        category: "EXAM",
      }),
      task("f", "Searching", "2027-01-03T18:30:00Z", {
        subject: "DSA",
        category: "EXAM",
      }),
    ],
  },
];
const { active, today } = agenda(rooms, now);
const ids = (options) =>
  findDeadlines(active, { ...defaults, ...options }, now, today)
    .map((x) => x.id)
    .join("");
assert.equal(ids({}), "abcef");
assert.equal(ids({ query: "  qUiz   Semester dbMs LAB  " }), "ab");
assert.equal(
  ids({
    status: "pending",
    room: "1",
    subject: "dbms",
    category: "LAB",
    from: today,
    to: today,
    query: "quiz 10",
  }),
  "a",
);
assert.equal(ids({ room: "2", category: "EXAM" }), "ef");
assert.equal(ids({ subject: "dsa", room: "1" }), "");
assert.equal(ids({ status: "today" }), "b");
assert.equal(ids({ status: "overdue" }), "a");
assert.equal(ids({ status: "completed" }), "c");
assert.equal(ids({ status: "week" }), "be");
assert.equal(ids({ status: "pending" }), "abef");
assert.equal(ids({ from: today, to: today }), "ab");
assert.equal(ids({ order: "title", query: "Quiz" }), "ba");
assert.equal(ids({ order: "late" }), "fecba");
assert.equal(ids({ order: "updated" }), "fecba");
assert.equal(ids({ query: "[.*]" }), "");
assert.equal(active.map((x) => x.id).join(""), "abcef");
assert.deepEqual(findDeadlines([], defaults, now, today), []);
console.log(
  "PASS: search, combined filters, duplicate class names, completion, IST boundaries and sorting",
);
