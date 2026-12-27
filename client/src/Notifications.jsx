import { useState, useEffect, useRef } from "react";
import axios from "axios";
import "./notifications.css";

const options = { withCredentials: true, timeout: 12000 };
export function useInbox(url, page, version) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, refresh] = useState(0);
  const serial = useRef(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const seq = ++serial.current;
      try {
        const { data } = await axios.get(url, {
          ...options,
          signal: controller.signal,
        });
        if (seq === serial.current) {
          setItems(data.items);
          setError("");
        }
      } catch (e) {
        if (controller.signal.aborted || seq !== serial.current) return;
        if (e.response?.status === 401) window.location.replace("/login");
        setItems(null);
        setError("Could not load notifications. Try refreshing.");
      }
    }
    load();
    const tick = setInterval(() => {
      if (!document.hidden) load();
    }, 60000);
    const visible = () => {
      if (!document.hidden) load();
    };
    document.addEventListener("visibilitychange", visible);
    return () => {
      serial.current++;
      controller.abort();
      clearInterval(tick);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [page, version, url, retry]);

  async function mark(keys) {
    if (!keys.length || busy) return;
    setBusy(true);
    try {
      await axios.post(url + "/read", { keys }, options);
      serial.current++;
      setItems(
        (prev) =>
          prev?.map((e) => (keys.includes(e.key) ? { ...e, read: true } : e)) ??
          null,
      );
      setError("");
    } catch (e) {
      setError(
        e.response?.status === 429
          ? "Too many requests. Please try again later."
          : "Could not save read status. Refresh and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return {
    items,
    busy,
    error,
    mark,
    reload: () => refresh((n) => n + 1),
    unread: (items || []).filter((e) => !e.read).map((e) => e.key),
  };
}

const format = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});
export default function Notifications({ inbox, openRoom }) {
  const [only, setOnly] = useState(false);
  const { items, busy, error, mark, unread, reload } = inbox;
  const rows = (items || []).filter((e) => !only || !e.read);
  return (
    <div className="canvas inbox">
      <div className="spread welcome">
        <div>
          <h1>Notifications</h1>
          <p>Latest 100 alerts · Last 30 days · IST</p>
        </div>
        <button
          className="solid"
          disabled={busy || !unread.length}
          onClick={() => mark(unread)}
        >
          Mark all as read
        </button>
      </div>
      <EmailSettings />
      <div className="inboxTabs">
        <button aria-pressed={!only} onClick={() => setOnly(false)}>
          All
        </button>
        <button aria-pressed={only} onClick={() => setOnly(true)}>
          Unread ({unread.length})
        </button>
      </div>
      {error && (
        <p role="alert">
          {error} <button onClick={reload}>Retry</button>
        </p>
      )}
      {!items && !error && <p role="status">Loading notifications…</p>}
      {items && !rows.length && (
        <div className="box quiet" role="status">
          <strong>
            {only ? "You’re all caught up" : "No notifications yet"}
          </strong>
          <p>
            Classroom changes and reminders for the next 24 hours appear here.
          </p>
        </div>
      )}
      {rows.length > 0 && (
        <div className="box alerts">
          {rows.map((e) => (
            <article key={e.key} className={e.read ? "" : "fresh"}>
              <div>
                <div className="eventMeta">
                  <b>{e.kind}</b>
                  <small>{format.format(e.at)}</small>
                </div>
                <h3>{e.title}</h3>
                <p>
                  {e.room.name} · {e.kind === "Cancelled" ? "Was due" : "Due"}{" "}
                  {format.format(new Date(e.dueDate))}
                </p>
              </div>
              <div className="eventActions">
                {!e.read && (
                  <button disabled={busy} onClick={() => mark([e.key])}>
                    Mark as read
                  </button>
                )}
                <button onClick={() => openRoom(e.room)}>
                  Open classroom →
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function EmailSettings() {
  const url = (
    import.meta.env.VITE_API_URL || "http://localhost:5000/api/auth"
  ).replace(/\/auth\/?$/, "/classes/email-settings");
  const [prefs, setPrefs] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    axios
      .get(url, { ...options, signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setPrefs(data);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setMessage(
            "Unable to load preferences. Reopen Notifications to retry.",
          );
      });
    return () => controller.abort();
  }, [url]);
  async function save() {
    setSaving(true);
    setMessage("");
    try {
      const { data } = await axios.post(url, prefs, options);
      setPrefs(data);
      setMessage("Preferences saved.");
    } catch {
      setMessage("Could not save. Try again.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className="box mailSettings">
      <strong>Email reminders</strong>
      <p>
        Choose when to receive reminders for unfinished tasks. Delivery depends
        on the email worker.
      </p>
      {prefs && (
        <div>
          {[
            ["emailDay", "24 hours before"],
            ["emailHour", "1 hour before"],
          ].map(([key, label]) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={prefs[key]}
                disabled={saving}
                onChange={(e) => {
                  setPrefs({ ...prefs, [key]: e.target.checked });
                  setMessage("Unsaved changes");
                }}
              />
              {label}
            </label>
          ))}
          <button className="solid" disabled={saving} onClick={save}>
            {saving ? "Saving…" : "Save preferences"}
          </button>
        </div>
      )}
      <small role="status">{message}</small>
    </section>
  );
}
