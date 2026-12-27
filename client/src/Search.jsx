import { useEffect, useState, useMemo } from "react";
import { defaults, findDeadlines, normalize } from "./searchFilters";
import Completion from "./Completion";
import "./search.css";

const statuses = [
  ["", "All"],
  ["pending", "Pending"],
  ["completed", "Completed"],
  ["overdue", "Overdue"],
  ["today", "Due today"],
  ["week", "Next 7 days"],
];
const orders = [
  ["soon", "Earliest due"],
  ["late", "Latest due"],
  ["title", "Title A–Z"],
  ["updated", "Recently updated"],
];
const due = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
function Field({ name, label, value, options, set }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => set(name, e.target.value)}>
        {options.map(([v, s]) => (
          <option key={v} value={v}>
            {s}
          </option>
        ))}
        {value && !options.some(([v]) => v === value) && (
          <option value={value}>Unavailable</option>
        )}
      </select>
    </label>
  );
}
export default function Search({
  rooms,
  active,
  today,
  now,
  filters: f,
  setFilters,
  openRoom,
  updateItem,
  saved,
}) {
  const [query, setQuery] = useState(f.query);
  const [expanded, expand] = useState(() =>
    [f.room, f.subject, f.category, f.from, f.to].some(Boolean),
  );
  useEffect(() => {
    const id = setTimeout(() => setQuery(f.query), 250);
    return () => clearTimeout(id);
  }, [f.query]);
  const set = (name, value) =>
    setFilters((prev) => ({ ...prev, [name]: value }));
  const reset = () => {
    setQuery("");
    setFilters(defaults);
  };
  const fields = [f.room, f.subject, f.category, f.from, f.to].filter(
    Boolean,
  ).length;
  const subjects = useMemo(() =>
    [...new Map(active.map((d) => [normalize(d.subject), d.subject]))]
      .sort((a, b) => a[0].localeCompare(b[0])), [active]);
  const categories = useMemo(() =>
    [...new Set(active.map((d) => d.category))]
      .sort()
      .map((c) => [c, c[0] + c.slice(1).toLowerCase()]), [active]);
  const { room, subject, category, status, from, to, order } = f;
  const invalid = from && to && from > to;
  // Depend on the debounced query, not the raw input in f.
  const rows = useMemo(() => {
    if (invalid) return [];
    return findDeadlines(active, {
      query, room, subject, category, status, from, to, order,
    }, now, today);
  }, [active, query, room, subject, category, status, from, to, order,
      invalid, now, today]);
  return (
    <div className="canvas finder">
      <div className="welcome">
        <h1>Find deadlines</h1>
        <p>Search across your classrooms · All dates in IST</p>
      </div>
      <div className="box tools">
        <div className="lookup">
          <div className="keyword">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="10" cy="10" r="7" />
              <path d="M15 15l6 6" />
            </svg>
            <input
              type="search"
              aria-label="Search deadlines"
              placeholder="Title, subject, classroom or category"
              maxLength={150}
              value={f.query}
              onChange={(e) => set("query", e.target.value)}
            />
          </div>
          <button
            className="filterButton"
            aria-expanded={expanded}
            aria-controls="filters"
            onClick={() => expand(!expanded)}
          >
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M2 7h7m5 0h8M2 17h10m5 0h5" />
              <circle cx="11" cy="7" r="2.5" />
              <circle cx="15" cy="17" r="2.5" />
            </svg>
            Filters{fields ? " (" + fields + ")" : ""}
          </button>
          <button className="reset" onClick={reset}>
            Reset
          </button>
        </div>
        <div id="filters" hidden={!expanded}>
          <Field
            name="room"
            label="Classroom"
            value={f.room}
            set={set}
            options={[
              ["", "All classrooms"],
              ...rooms.map((r) => [r.id, r.name]),
            ]}
          />
          <Field
            name="subject"
            label="Subject"
            value={f.subject}
            set={set}
            options={[["", "All subjects"], ...subjects]}
          />
          <Field
            name="category"
            label="Category"
            value={f.category}
            set={set}
            options={[["", "All categories"], ...categories]}
          />
          <label>
            Due from
            <input
              type="date"
              value={f.from}
              onChange={(e) => set("from", e.target.value)}
            />
          </label>
          <label>
            Due through
            <input
              type="date"
              value={f.to}
              onChange={(e) => set("to", e.target.value)}
            />
          </label>
        </div>
        {invalid && (
          <p role="alert">Choose an end date on or after the start date.</p>
        )}
        <div
          className="chips"
          role="group"
          aria-label="Completion and due status"
        >
          {statuses.map(([key, label]) => (
            <button
              key={key}
              aria-pressed={f.status === key}
              onClick={() => set("status", key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="spread resultHead">
        <strong role="status">
          {invalid
            ? "Check dates"
            : query !== f.query
              ? "Searching…"
              : rows.length + " of " + active.length + " deadlines"}
        </strong>
        <Field
          name="order"
          label="Sort by"
          value={f.order}
          set={set}
          options={orders}
        />
      </div>
      <div role="status" className="visuallyHidden">
        {saved}
      </div>
      {!invalid && (
        <div className="box results" aria-busy={query !== f.query}>
          {rows.length === 0 ? (
            <div className="nothing">
              <h3>
                {active.length
                  ? "No matching deadlines"
                  : "No active deadlines"}
              </h3>
              <p>
                {active.length
                  ? "Try fewer filters or a shorter search."
                  : "Active deadlines from your classrooms will appear here."}
              </p>
              {active.length > 0 && (
                <button onClick={reset}>Clear all filters</button>
              )}
            </div>
          ) : (
            rows.map((d) => {
              const status = d.completedAt
                ? "Completed"
                : Date.parse(d.dueDate) <= now
                  ? "Overdue"
                  : d.date === today
                    ? "Due today"
                    : "Upcoming";
              return (
                <div key={d.id} className="taskline">
                  <Completion
                    compact
                    item={d}
                    roomId={d.room.id}
                    onSaved={(value) => updateItem(d, value)}
                  />
                  <button
                    className="result"
                    onClick={() => openRoom(d.room)}
                    title="Open classroom deadlines"
                  >
                    <span className="tasktext">
                      <strong>{d.title}</strong>
                      <small>
                        {d.subject} · {d.room.name}
                      </small>
                    </span>
                    <span className="kind">{d.category.toLowerCase()}</span>
                    <time dateTime={d.dueDate}>
                      {due.format(new Date(d.dueDate))}
                    </time>
                    <span className={"state " + status.split(" ")[0]}>
                      {status}
                    </span>
                    <span aria-hidden="true">›</span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
