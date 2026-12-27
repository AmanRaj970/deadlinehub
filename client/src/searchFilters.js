import { add } from "./agenda.js";
export const defaults = {
  query: "",
  room: "",
  subject: "",
  category: "",
  status: "",
  from: "",
  to: "",
  order: "soon",
};
export const normalize = (value) =>
  value.normalize("NFKC").trim().toLowerCase();
const compare = (a, b) =>
  a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });
const byDate = (a, b) => Date.parse(a.dueDate) - Date.parse(b.dueDate);
const byName = (a, b) => compare(a.title, b.title);
const sorters = {
  soon: byDate,
  late: (a, b) => byDate(b, a),
  title: byName,
  updated: (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
};

export function matchesStatus(task, status, now, today) {
  switch (status) {
    case "completed":
      return Boolean(task.completedAt);
    case "pending":
      return !task.completedAt;
    case "overdue":
      return !task.completedAt && Date.parse(task.dueDate) <= now;
    case "today":
      return (
        !task.completedAt &&
        task.date === today &&
        Date.parse(task.dueDate) > now
      );
    case "week":
      return (
        !task.completedAt &&
        Date.parse(task.dueDate) > now &&
        task.date <= add(today, 6)
      );
    default:
      return true;
  }
}

// The agenda has already converted each due date to a YYYY-MM-DD key in IST.
export function findDeadlines(items, filters, now, today) {
  const { room, subject, category, from, to, status, order, query } = filters;
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const results = items.filter((d) => {
    if (
      d.status !== "ACTIVE" ||
      (room && d.room.id !== room) ||
      (subject && normalize(d.subject) !== subject) ||
      (category && d.category !== category)
    )
      return false;
    if (
      (from && d.date < from) ||
      (to && d.date > to) ||
      !matchesStatus(d, status, now, today)
    )
      return false;
    const haystack = normalize(
      [d.title, d.subject, d.room.name, d.category].join(" "),
    );
    return words.every((term) => haystack.includes(term));
  });
  const sort = sorters[order] || byDate;
  return results.sort(
    (a, b) => sort(a, b) || byDate(a, b) || byName(a, b) || compare(a.id, b.id),
  );
}
