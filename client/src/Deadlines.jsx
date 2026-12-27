import Completion from "./Completion";
import { useEffect, useState } from "react";
import "./deadlines.css";
const categories = [
  "Assignment",
  "Exam",
  "Project",
  "Lab",
  "Presentation",
  "Other",
];
const format = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
const when = (date) => format.format(new Date(date)) + " IST";
const inputTime = (date) =>
  date
    ? new Date(Date.parse(date) + 330 * 60000).toISOString().slice(0, 16)
    : "";

export default function Deadlines({ api, room, back }) {
  const path = "/" + room.id + "/deadlines";
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  const [list, setList] = useState(null);
  const [rev, reload] = useState(0);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  function fail(e) {
    if (e.response?.status === 401) window.location.replace("/login");
    else
      setError(
        e.response?.data?.error ||
          "Unable to reach the server. Please try again.",
      );
  }
  function open(next) {
    setForm(next);
    setError("");
    setNotice("");
  }
  function refresh(msg = "") {
    open(null);
    setList(null);
    reload((v) => v + 1);
    setNotice(msg);
  }
  useEffect(() => {
    let live = true;
    api
      .get(path)
      .then((res) => {
        if (live) setList(res.data);
      })
      .catch((e) => {
        if (live) fail(e);
      });
    return () => {
      live = false;
    };
  }, [api, path, rev]);
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError("");
    try {
      if (!form.cancel) {
        const stamp = new Date(values.dueDate + ":00+05:30");
        if (!Number.isFinite(+stamp))
          return setError("Select a valid date and time.");
        values.dueDate = stamp.toISOString();
      }
      if (form.id) values.version = form.version;
      await api.post(
        form.id
          ? path + "/" + form.id + (form.cancel ? "/cancel" : "/edit")
          : path,
        values,
      );
      refresh(
        form.cancel
          ? "Deadline cancelled."
          : form.id
            ? "Changes saved."
            : "Deadline published.",
      );
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="dead">
      <div className="line">
        <button disabled={busy} onClick={back}>
          ← Classrooms
        </button>
        {!form && (
          <div className="actions">
            <button onClick={() => refresh()}>Reload</button>
            {list?.canManage && (
              <button className="primary" onClick={() => open({})}>
                + Add deadline
              </button>
            )}
          </div>
        )}
      </div>
      <h2>{room.name} · Deadlines</h2>
      {notice && (
        <p role="status" className="success">
          {notice}
        </p>
      )}
      {form ? (
        <form onSubmit={save}>
          <h2>
            {form.cancel
              ? "Cancel " + form.title + "?"
              : form.id
                ? "Edit deadline"
                : "New deadline"}
          </h2>
          {form.cancel ? (
            <p>
              Everyone will see this as cancelled. The revision history stays
              available. This action is final.
            </p>
          ) : (
            <>
              <label>
                Title
                <input
                  name="title"
                  required
                  maxLength="200"
                  defaultValue={form.title}
                />
              </label>
              <div className="pair">
                <label>
                  Subject
                  <input
                    name="subject"
                    required
                    maxLength="100"
                    defaultValue={form.subject}
                  />
                </label>
                <label>
                  Category
                  <select name="category" defaultValue={form.category}>
                    {categories.map((c) => (
                      <option key={c} value={c.toUpperCase()}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Due date and time (IST)
                <input
                  type="datetime-local"
                  required
                  name="dueDate"
                  min="1001-01-01T00:00"
                  max="9999-12-31T23:59"
                  defaultValue={inputTime(form.dueDate)}
                />
              </label>
              <label>
                Instructions (optional)
                <textarea
                  name="description"
                  maxLength="3000"
                  defaultValue={form.description || ""}
                />
              </label>
              <label>
                Source (optional)
                <input
                  name="source"
                  maxLength="500"
                  defaultValue={form.source || ""}
                  placeholder="e.g. Faculty notice, 8 January"
                />
              </label>
            </>
          )}
          {form.id && (
            <label>
              Reason for change
              <input required maxLength="500" name="reason" />
            </label>
          )}
          <div className="actions">
            <button
              disabled={busy}
              className={form.cancel ? "danger" : "primary"}
            >
              {busy
                ? "Saving…"
                : form.cancel
                  ? "Confirm cancellation"
                  : form.id
                    ? "Save changes"
                    : "Publish"}
            </button>
            <button type="button" disabled={busy} onClick={() => refresh()}>
              Discard & reload
            </button>
          </div>
        </form>
      ) : !list ? (
        !error && <p>Loading deadlines…</p>
      ) : !list.deadlines.length ? (
        <p>No deadlines published yet.</p>
      ) : (
        list.deadlines.map((d) => {
          const cancelled = d.status === "CANCELLED";
          const past = Date.parse(d.dueDate) <= now;
          return (
            <article key={d.id} className={cancelled ? "cancelled" : ""}>
              <div className="line">
                <strong>
                  {d.subject} · {d.category.toLowerCase()}
                </strong>
                <span
                  className={
                    cancelled || (past && !d.completedAt) ? "muted" : ""
                  }
                >
                  {cancelled
                    ? "Cancelled"
                    : d.completedAt
                      ? "Completed"
                      : past
                        ? "Past due"
                        : "Upcoming"}
                </span>
              </div>
              <h3>{d.title}</h3>
              <time dateTime={d.dueDate}>{when(d.dueDate)}</time>
              {d.description && <p>{d.description}</p>}
              {d.source && <p>Source · {d.source}</p>}
              {!cancelled && (
                <div className="personal">
                  <Completion
                    item={d}
                    roomId={room.id}
                    onSaved={(completedAt) => {
                      setList((current) =>
                        current
                          ? {
                              ...current,
                              deadlines: current.deadlines.map((item) =>
                                item.id === d.id
                                  ? { ...item, completedAt }
                                  : item,
                              ),
                            }
                          : current,
                      );
                      setNotice(
                        completedAt
                          ? "Marked complete for you."
                          : "Moved back to pending.",
                      );
                    }}
                  />
                  <small>
                    {d.completedAt
                      ? "Completed " + when(d.completedAt)
                      : "Only visible to you"}
                  </small>
                </div>
              )}
              <details>
                <summary>Revision history ({d.history.length})</summary>
                {d.history.map((h) => (
                  <div key={h.id} className="revision">
                    <strong>
                      v{h.version} · {h.editor.name} · {when(h.changedAt)}
                    </strong>
                    {h.oldDueDate !== h.newDueDate && (
                      <p>
                        {when(h.oldDueDate)} → {when(h.newDueDate)}
                      </p>
                    )}
                    <p>{h.reason}</p>
                  </div>
                ))}
                <small>
                  Published by {d.creator.name} · {when(d.createdAt)}
                </small>
              </details>
              {list.canManage && !cancelled && (
                <div className="actions">
                  <button onClick={() => open(d)}>Edit</button>
                  <button
                    className="remove"
                    onClick={() => open({ ...d, cancel: true })}
                  >
                    Cancel deadline
                  </button>
                </div>
              )}
            </article>
          );
        })
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
