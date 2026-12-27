import Notifications, { useInbox } from "./Notifications";
import Search from "./Search";
import { defaults } from "./searchFilters";
import Completion from "./Completion";
import { useState, useEffect, useMemo } from "react";
import { Navigate } from "react-router-dom";
import axios from "axios";
import { useSession } from "./session";
import Classrooms from "./Classrooms";
import { agenda, day, add } from "./agenda";
import "./dashboard.css";

const shapes = {
  Notifications:
    "M18 9a6 6 0 0 0-12 0c0 6-3 6-3 8h18c0-2-3-2-3-8 M10 20a2 2 0 0 0 4 0",
  Search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6",
  Overview: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  Classrooms: "M2 7l10-4 10 4-10 5z M6 10v6q6 5 12 0v-6 M22 8v8",
  Calendar: "M3 5h18v16H3z M7 3v4 M17 3v4 M3 10h18 M8 15h2 M14 15h2",
  Updates: "M3 12a9 9 0 1 0 3-7L3 8 M3 3v5h5 M12 7v5l3 2",
  list: "M9 6h12 M9 12h12 M9 18h12 M3 6h1 M3 12h1 M3 18h1",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l3 2",
  alert: "M12 3L2 21h20z M12 10v4 M12 17v.1",
  menu: "M3 5h18v14H3z M9 6v12",
  moon: "M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0 M12 1v2 M12 21v2 M1 12h2 M21 12h2 M4 4l2 2 M18 18l2 2 M20 4l-2 2 M6 18l-2 2",
  exit: "M10 4H4v16h6 M9 12h12 M16 7l5 5-5 5",
  file: "M5 3h9l5 5v13H5z M14 3v6h5 M9 13h6 M9 17h4",
  arrow: "M9 6l6 6-6 6",
  back: "M15 6l-6 6 6 6",
  check: "M5 12l4 4 10-10",
};
function Icon({ name }) {
  return (
    <svg
      aria-hidden="true"
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={shapes[name]} />
    </svg>
  );
}
const fmt = (date, opt) =>
  new Date(date).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", ...opt });
const short = (date) => fmt(date, { day: "numeric", month: "short" });
const time = (date) => fmt(date, { hour: "numeric", minute: "2-digit" });
const labels = ["All deadlines", "Due today", "Upcoming", "Overdue"];
const url = (
  import.meta.env.VITE_API_URL || "http://localhost:5000/api/auth"
).replace(/\/auth\/?$/, "/classes/overview");

function Calendar({ today, counts, pick, choose }) {
  const [month, setMonth] = useState((pick || today).slice(0, 7) + "-01");
  useEffect(() => {
    if (pick) setMonth(pick.slice(0, 7) + "-01");
  }, [pick]);
  const offset = (new Date(month).getUTCDay() + 6) % 7;
  const move = (n) => {
    const dt = new Date(month);
    dt.setUTCMonth(dt.getUTCMonth() + n);
    setMonth(dt.toISOString().slice(0, 10));
  };
  return (
    <div className="box calendar">
      <div className="spread">
        <h3>{fmt(month, { month: "long", year: "numeric" })}</h3>
        <div>
          <button aria-label="Previous month" onClick={() => move(-1)}>
            <Icon name="back" />
          </button>
          <button aria-label="Next month" onClick={() => move(1)}>
            <Icon name="arrow" />
          </button>
        </div>
      </div>
      <div className="dates">
        {"MTWTFSS".split("").map((w, i) => (
          <small key={i}>{w}</small>
        ))}
        {Array.from({ length: 42 }, (_, i) => add(month, i - offset)).map(
          (date, i) =>
            i >= 35 &&
            add(month, 35 - offset).slice(0, 7) !== month.slice(0, 7) ? null : (
              <button
                key={date}
                aria-label={date + " · " + (counts[date] || 0) + " deadlines"}
                aria-pressed={date === pick}
                className={
                  (date === today ? "current " : "") +
                  (date.slice(0, 7) !== month.slice(0, 7) ? "dim " : "") +
                  (counts[date] ? "marked" : "")
                }
                onClick={() => choose(date)}
              >
                {Number(date.slice(-2))}
              </button>
            ),
        )}
      </div>
      <div className="spread legend">
        <small>● Deadline</small>
        <button
          onClick={() => {
            setMonth(today.slice(0, 7) + "-01");
            choose(today);
          }}
        >
          Today
        </button>
      </div>
    </div>
  );
}
export default function Dashboard() {
  const { user, logout } = useSession();
  return user ? (
    <Workspace key={user.id} user={user} logout={logout} />
  ) : (
    <Navigate replace to="/login" />
  );
}
function Workspace({ user, logout }) {
  const [page, setPage] = useState("Overview"),
    [room, setRoom] = useState(null);
  const [dark, theme] = useState(
    () => localStorage.getItem("dh-dark") === "true",
  );
  const [mini, collapse] = useState(false),
    [drawer, toggle] = useState(false);
  const [rooms, setRooms] = useState(null),
    [error, setError] = useState(""),
    [version, reload] = useState(0);
  const [now, tick] = useState(Date.now),
    [filter, setFilter] = useState(-1),
    [pick, setPick] = useState(null);
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (page === "Classrooms") return;
    const ctrl = new AbortController();
    async function load() {
      try {
        const { data } = await axios.get(url, {
          withCredentials: true,
          signal: ctrl.signal,
          timeout: 12000,
        });
        if (!ctrl.signal.aborted) {
          setRooms(data.rooms);
          setError("");
          tick(Date.now());
        }
      } catch (e) {
        if (ctrl.signal.aborted) return;
        if (e.response?.status === 401) window.location.replace("/login");
        else setError("Could not load your deadlines. Refresh to try again.");
      }
    }
    load();
    const id = setInterval(load, 60000);
    return () => {
      ctrl.abort();
      clearInterval(id);
    };
  }, [page, version]);
  function go(next, selected = null) {
    toggle(false);
    setRoom(selected);
    setPage(next);
    setFilter(-1);
    setPick(next === "Calendar" ? day(Date.now()) : null);
    setError("");
    if (page === "Classrooms") setRooms(null);
    window.scrollTo(0, 0);
  }
  const {
    today,
    active,
    next,
    todayRows,
    future,
    past,
    updates,
    completed,
    pending,
    percent,
  } = useMemo(() => agenda(rooms || [], now), [rooms, now]);
  const counts = {};
  for (const d of active) counts[d.date] = (counts[d.date] || 0) + 1;
  const groups = [active, todayRows, future, past, pending, completed];
  const workload = {};
  for (const d of pending) workload[d.date] = (workload[d.date] || 0) + 1;
  const [saved, setSaved] = useState("");
  function updateItem(item, completedAt) {
    setRooms(
      (current) =>
        current?.map((r) =>
          r.id === item.room.id
            ? {
                ...r,
                deadlines: r.deadlines.map((d) =>
                  d.id === item.id ? { ...d, completedAt } : d,
                ),
              }
            : r,
        ) ?? null,
    );
    setSaved(
      item.title + (completedAt ? " marked complete." : " moved to pending."),
    );
    reload((n) => n + 1);
  }
  const focus = (date) => {
    setPage("Calendar");
    setFilter(-1);
    setPick(date);
  };
  const list = pick
    ? active.filter((d) => d.date === pick)
    : page === "Updates"
      ? updates
      : groups[filter] || next;
  const hour = new Date(now + 19800000).getUTCHours();
  const week = Array.from({ length: 7 }, (_, i) => add(today, i)),
    peak = Math.max(1, ...week.map((k) => workload[k] || 0));
  const title = pick
    ? fmt(pick, { day: "numeric", month: "long", year: "numeric" })
    : page === "Updates"
      ? "Recent changes"
      : [...labels, "Pending", "Completed"][filter] || "Next deadlines";
  const [filters, setFilters] = useState(defaults);
  const inbox = useInbox(
    url.replace(/overview$/, "notifications"),
    page,
    version,
  );
  const menu = [
    "Overview",
    "Search",
    "Classrooms",
    "Calendar",
    "Updates",
    "Notifications",
  ];
  function row(d, change = false) {
    const cancelled = d.status === "CANCELLED",
      late = Date.parse(d.dueDate) <= now;
    return (
      <div
        className={
          "taskline" + (d.completedAt && !cancelled ? " finished" : "")
        }
        key={d.id}
      >
        {!change && (
          <Completion
            compact
            item={d}
            roomId={d.room.id}
            onSaved={(stamp) => updateItem(d, stamp)}
          />
        )}
        <button className="task" onClick={() => go("Classrooms", d.room)}>
          {change && (
            <span className="tile c0">
              <Icon name="file" />
            </span>
          )}
          <span className="tasktext">
            <strong>{d.title}</strong>
            <small>
              {d.subject} · {d.room.name}
            </small>
          </span>
          <span
            className={
              "when " +
              (d.completedAt && !change
                ? "completeDate"
                : late || cancelled
                  ? "red"
                  : d.date === today
                    ? "amber"
                    : "")
            }
          >
            {change
              ? cancelled
                ? "Cancelled"
                : "Revised"
              : d.completedAt
                ? "Done"
                : d.date === today
                  ? "Today"
                  : short(d.dueDate)}
            <small>
              {change
                ? short(d.updatedAt)
                : d.completedAt
                  ? short(d.completedAt)
                  : time(d.dueDate)}
            </small>
          </span>
          <Icon name="arrow" />
        </button>
      </div>
    );
  }
  return (
    <div
      className={
        "hub" +
        (dark ? " night" : "") +
        (mini ? " mini" : "") +
        (drawer ? " opened" : "")
      }
      onKeyDown={(e) => {
        if (e.key === "Escape") toggle(false);
      }}
    >
      {drawer && (
        <button
          aria-label="Close navigation"
          className="shade"
          onClick={() => toggle(false)}
        />
      )}
      <nav className="rail" aria-label="Workspace">
        <div className="brand">
          <b>
            <Icon name="check" />
          </b>
          <span>DeadlineHub</span>
        </div>
        {menu.map((key) => (
          <button
            key={key}
            aria-label={key}
            title={key}
            aria-current={key === page ? "page" : undefined}
            onClick={() => go(key)}
          >
            <Icon name={key} />
            <span>{key}</span>
          </button>
        ))}
        <div className="railend">
          <button
            aria-label="Log out"
            onClick={() =>
              logout().catch(() => setError("Log out failed. Please retry."))
            }
          >
            <Icon name="exit" />
            <span>Log out</span>
          </button>
        </div>
      </nav>
      <div className="stage">
        <div className="bar spread">
          <div>
            <button
              aria-label="Toggle sidebar"
              onClick={() =>
                matchMedia("(max-width:800px)").matches
                  ? toggle(!drawer)
                  : collapse(!mini)
              }
            >
              <Icon name="menu" />
            </button>
            <strong>{page}</strong>
          </div>
          <div>
            <button
              className="bell"
              aria-label={
                "Open notifications, " + inbox.unread.length + " unread"
              }
              title="Notifications"
              onClick={() =>
                page === "Notifications" ? inbox.reload() : go("Notifications")
              }
            >
              <Icon name="Notifications" />
              {inbox.unread.length > 0 && <span>{inbox.unread.length}</span>}
            </button>
            {page !== "Search" && (
              <button
                aria-label="Find deadlines"
                title="Find deadlines"
                onClick={() => go("Search")}
              >
                <Icon name="Search" />
              </button>
            )}
            {page !== "Classrooms" && (
              <button
                aria-label="Refresh dashboard"
                title="Refresh dashboard"
                onClick={() => reload((n) => n + 1)}
              >
                <Icon name="Updates" />
              </button>
            )}
            <button
              aria-label={dark ? "Light mode" : "Dark mode"}
              onClick={() => {
                localStorage.setItem("dh-dark", String(!dark));
                theme(!dark);
              }}
            >
              <Icon name={dark ? "sun" : "moon"} />
            </button>
            <b className="avatar" title={user.name}>
              {user.name
                .split(/\s+/)
                .slice(0, 2)
                .map((x) => x[0])
                .join("")
                .toUpperCase()}
            </b>
          </div>
        </div>
        {error && <p role="alert">{error}</p>}
        {page === "Classrooms" ? (
          <Classrooms key={room?.id || "all"} initialRoom={room} />
        ) : page === "Notifications" ? (
          <Notifications inbox={inbox} openRoom={(r) => go("Classrooms", r)} />
        ) : !rooms ? (
          <p className="hint">{error ? "" : "Loading your dashboard…"}</p>
        ) : page === "Search" ? (
          <Search
            rooms={rooms}
            active={active}
            today={today}
            now={now}
            filters={filters}
            setFilters={setFilters}
            openRoom={(r) => go("Classrooms", r)}
            updateItem={updateItem}
            saved={saved}
          />
        ) : (
          <div className="canvas">
            <div className="spread welcome">
              <div>
                <h1>
                  {page === "Overview"
                    ? "Good " +
                      (hour < 12
                        ? "morning"
                        : hour < 17
                          ? "afternoon"
                          : "evening") +
                      ", " +
                      user.name.split(" ")[0]
                    : page}
                </h1>
                <p>
                  {fmt(now, {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}{" "}
                  · IST
                </p>
              </div>
              <button className="solid" onClick={() => go("Classrooms")}>
                <Icon name="Classrooms" />
                My classrooms
              </button>
            </div>
            {page === "Overview" && (
              <div className="metrics">
                {labels.map((s, i) => (
                  <button
                    key={s}
                    aria-pressed={filter === i}
                    onClick={() => setFilter(i === filter ? -1 : i)}
                  >
                    <span className={"tile c" + i}>
                      <Icon name={["list", "clock", "Calendar", "alert"][i]} />
                    </span>
                    <span>
                      <small>{s}</small>
                      <b>{groups[i].length}</b>
                    </span>
                  </button>
                ))}
              </div>
            )}
            {page === "Overview" && (
              <div className="box myprogress">
                <div className="progressText">
                  <div className="spread">
                    <strong>My progress</strong>
                    <b>{active.length ? percent + "%" : "—"}</b>
                  </div>
                  <progress
                    max={active.length || 1}
                    value={completed.length}
                    aria-label="Personal completion"
                  />
                  <small>
                    {completed.length} of {active.length} active deadlines
                    completed
                  </small>
                </div>
                <div className="progressTabs">
                  {["Pending", "Completed"].map((name, i) => (
                    <button
                      key={name}
                      aria-pressed={filter === i + 4}
                      onClick={() => setFilter(filter === i + 4 ? -1 : i + 4)}
                    >
                      {name} · {groups[i + 4].length}
                    </button>
                  ))}
                </div>
                {rooms.length > 0 && (
                  <details className="byRoom">
                    <summary>Progress by classroom</summary>
                    {rooms.map((r) => {
                      const tasks = r.deadlines.filter(
                        (d) => d.status === "ACTIVE",
                      );
                      const n = tasks.filter((d) => d.completedAt).length;
                      return (
                        <div key={r.id} className="spread">
                          <span>{r.name}</span>
                          <strong>
                            {tasks.length
                              ? n +
                                " / " +
                                tasks.length +
                                " · " +
                                Math.round((100 * n) / tasks.length) +
                                "%"
                              : "No active tasks"}
                          </strong>
                        </div>
                      );
                    })}
                  </details>
                )}
              </div>
            )}
            <div className="visuallyHidden" role="status">
              {saved}
            </div>
            <div className={"panels " + (page === "Calendar" ? "flip" : "")}>
              <div className="column">
                <div className="box">
                  <div className="spread">
                    <h3>{title}</h3>
                    {page === "Overview" ? (
                      <button
                        className="accent"
                        onClick={() => setFilter(filter === 0 ? -1 : 0)}
                      >
                        {filter === 0 ? "Next up" : "View all"}
                      </button>
                    ) : (
                      <button className="accent" onClick={() => go("Overview")}>
                        Back to overview
                      </button>
                    )}
                  </div>
                  {list.length ? (
                    list.map((d) => row(d, page === "Updates"))
                  ) : (
                    <p className="hint">
                      {!rooms.length
                        ? "Create or join a classroom to see deadlines here."
                        : page === "Updates"
                          ? "No revisions or cancellations yet."
                          : pick
                            ? "No deadlines on this day."
                            : filter < 0
                              ? "No upcoming deadlines. Check Overdue for unfinished work."
                              : "No matching deadlines."}
                    </p>
                  )}
                </div>
                {page === "Overview" && (
                  <div className="box">
                    <div className="spread">
                      <h3>Recently updated</h3>
                      <button className="accent" onClick={() => go("Updates")}>
                        All updates
                      </button>
                    </div>
                    {updates.length ? (
                      updates.slice(0, 3).map((d) => row(d, true))
                    ) : (
                      <p className="hint">
                        Revisions and cancellations will appear here.
                      </p>
                    )}
                  </div>
                )}
              </div>
              <div className="column">
                <Calendar
                  today={today}
                  counts={counts}
                  pick={pick}
                  choose={focus}
                />
                <div className="box week">
                  <h3>Pending · next 7 days</h3>
                  <div>
                    {week.map((date) => (
                      <button
                        key={date}
                        aria-label={date + " workload"}
                        onClick={() => focus(date)}
                      >
                        <small>{workload[date] || 0}</small>
                        <span
                          style={{
                            height: ((workload[date] || 0) * 70) / peak + 3,
                          }}
                        />
                        <small>{fmt(date, { weekday: "short" })}</small>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
