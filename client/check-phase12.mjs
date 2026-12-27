import assert from "node:assert/strict";
import { agenda } from "./src/agenda.js";
import { defaults, findDeadlines } from "./src/searchFilters.js";

const now = Date.parse("2026-12-31T23:59:59+05:30");

const item = (id, offset, extra = {}) => ({
  id,
  title: "SQL Quiz " + id,
  subject: "DBMS",
  category: "LAB",
  status: "ACTIVE",
  dueDate: new Date(now + offset).toISOString(),
  updatedAt: new Date(now).toISOString(),
  ...extra,
});

function view(tasks, time = now) {
  const state = agenda(
    [
      {
        id: "A",
        name: "Semester 5",
        deadlines: tasks,
      },
    ],
    time
  );

  const ids = (status, options = {}) =>
    findDeadlines(
      state.active,
      { ...defaults, status, ...options },
      time,
      state.today
    ).map((d) => d.id);

  return { ...state, ids };
}

// Test 1 - Deadline status
const tasks = [
  item("1", 0),
  item("2", 2000),
  item("3", 0, { status: "CANCELLED" }),
];

const original = structuredClone(tasks);
const before = view(tasks);

assert.deepEqual(before.ids("overdue"), ["1"]);
assert.deepEqual(before.ids("today"), []);
assert.deepEqual(before.ids("week"), ["2"]);

// Test 2 - IST midnight and year rollover
const midnight = view(tasks, now + 1000);

assert.equal(midnight.today, "2027-01-01");
assert.deepEqual(midnight.ids("today"), ["2"]);

assert.deepEqual(
  view(tasks, now + 2000).ids("overdue"),
  ["1", "2"]
);

// Test 3 - Personal completion progress
const done = view([
  {
    ...tasks[0],
    completedAt: new Date(now).toISOString(),
  },
  ...tasks.slice(1),
]);

assert.equal(done.percent, 50);
assert.deepEqual(done.ids("pending"), ["2"]);
assert.deepEqual(done.ids("completed"), ["1"]);
assert.deepEqual(done.ids("overdue"), []);

assert.equal(view(tasks).percent, 0);

// Test 4 - Original data remains unchanged
assert.deepEqual(tasks, original);

// Test 5 - Search with 5000 deadlines
const large = view(
  Array.from(
    { length: 5000 },
    (_, i) => item(String(i), i * 1000)
  )
);

const order = large.active.map((d) => d.id);

assert.deepEqual(
  large.ids("pending", {
    query: "ＳＱＬ 4999",
    room: "A",
  }),
  ["4999"]
);

// Test 6 - Sorting
assert.equal(
  large.ids("", { order: "late" })[0],
  "4999"
);

assert.deepEqual(
  large.active.map((d) => d.id),
  order
);

console.log(
  "PASS - IST rollover, progress, cancellation and 5000 deadlines"
);