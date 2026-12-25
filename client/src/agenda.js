// College dates use IST even if the viewer's device is in another zone.
export const day = (value) =>
  new Date(+new Date(value) + 19800000).toISOString().slice(0, 10);
export const add = (key, n) =>
  new Date(Date.parse(key) + n * 86400000).toISOString().slice(0, 10);
export function agenda(rooms, now) {
  const today = day(now);
  const rows = rooms.flatMap(({ id, name, deadlines }) =>
    deadlines.map((item) => ({
      ...item,
      room: { id, name },
      date: day(item.dueDate),
    })),
  );
  const active = rows
    .filter((d) => d.status === "ACTIVE")
    .sort((a, b) => Date.parse(a.dueDate) - Date.parse(b.dueDate));
  const completed = active
    .filter((d) => d.completedAt)
    .sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt));
  const pending = active.filter((d) => !d.completedAt);
  const percent = active.length
    ? Math.round((100 * completed.length) / active.length)
    : 0;
  const next = pending.filter((d) => Date.parse(d.dueDate) > +now);
  return {
    today,
    active,
    next,
    completed,
    pending,
    percent,
    todayRows: next.filter((d) => d.date === today),
    future: next.filter((d) => d.date !== today),
    past: pending.filter((d) => Date.parse(d.dueDate) <= +now).reverse(),
    updates: rows
      .filter((d) => d.version > 1)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)),
  };
}
