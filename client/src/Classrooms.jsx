import { useState, useEffect } from "react";
import { Navigate } from "react-router-dom";
import axios from "axios";
import { useSession } from "./session";
import "./classrooms.css";

const api = axios.create({
  baseURL: (
    import.meta.env.VITE_API_URL || "http://localhost:5000/api/auth"
  ).replace(/\/auth\/?$/, "/classes"),
  withCredentials: true,
  timeout: 10000,
});
function message(e) {
  if (e.response?.status === 401) window.location.replace("/login");
  return (
    e.response?.data?.error ||
    "Request failed. Check your connection and refresh."
  );
}

export default function Classrooms() {
  const { user, logout } = useSession();
  return user ? (
    <Board key={user.id} user={user} logout={logout} />
  ) : (
    <Navigate replace to="/login" />
  );
}

function Board({ user, logout }) {
  const [rooms, setRooms] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [mode, setMode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [invite, setInvite] = useState(null);
  const [copied, setCopied] = useState("");
  const [selected, select] = useState(null);
  const [members, setMembers] = useState([]);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let live = true;
    api
      .get("/")
      .then((r) => {
        if (live) setRooms(r.data.classes);
      })
      .catch((e) => {
        if (live) setError(message(e));
      });
    return () => {
      live = false;
    };
  }, [refresh]);
  function switchMode(next, room = null) {
    setMode(next);
    select(room);
    setNotice("");
    setError("");
    setCopied("");
  }
  async function run(fn) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  function submit(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    run(async () => {
      const url =
        mode === "join"
          ? "/join"
          : mode === "rotate"
            ? "/" + selected.id + "/invite"
            : "/";
      const result = await api.post(url, data);
      switchMode("");
      if (result.data.code)
        setInvite({
          code: result.data.code,
          name: result.data.classroom?.name || selected.name,
        });
      else setNotice("You joined the classroom.");
      setRefresh((n) => n + 1);
    });
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(invite.code);
      setCopied("Copied");
    } catch {
      setCopied("Select and copy the code manually.");
    }
  }
  return (
    <div className="board">
      <nav>
        <header>
          <b aria-hidden="true">✓</b>DeadlineHub
        </header>
        <button disabled={busy} onClick={() => run(logout)}>
          Log out
        </button>
      </nav>
      <div className="work">
        <p className="hello">Hi, {user.name}</p>
        <div className="line">
          <h1>My classrooms</h1>
          <div className="actions">
            <button disabled={busy} onClick={() => switchMode("join")}>
              Join with code
            </button>
            <button
              className="primary"
              disabled={busy || !!invite}
              onClick={() => switchMode("create")}
            >
              + Create classroom
            </button>
          </div>
        </div>
        {invite && (
          <article className="invite">
            <strong>Invite classmates to {invite.name}</strong>
            <p>
              Save this code before closing. Share it privately. Only its hash
              is stored.
            </p>
            <div className="line">
              <code>{invite.code}</code>
              <div className="actions">
                <button onClick={copy}>Copy code</button>
                <button
                  onClick={() => {
                    setInvite(null);
                    setCopied("");
                  }}
                >
                  Done
                </button>
              </div>
            </div>
            <small role="status">{copied}</small>
          </article>
        )}
        {notice && (
          <p role="status" className="success">
            {notice}
          </p>
        )}
        {mode && (
          <form key={mode} onSubmit={submit}>
            {mode === "create" && (
              <>
                <h2>Create a classroom</h2>
                <label htmlFor="name">Classroom name</label>
                <input
                  id="name"
                  name="name"
                  maxLength="150"
                  required
                  placeholder="IT · Semester 5"
                />
                <label htmlFor="desc">Description (optional)</label>
                <input id="desc" name="description" maxLength="500" />
              </>
            )}
            {mode === "join" && (
              <>
                <h2>Join a classroom</h2>
                <label htmlFor="code">Invite code</label>
                <input
                  id="code"
                  name="code"
                  required
                  maxLength="60"
                  autoComplete="off"
                  placeholder="Paste the 20-character code"
                />
              </>
            )}
            {mode === "rotate" && (
              <>
                <h2>Replace the invite code for {selected.name}?</h2>
                <p>
                  The old code will stop working. Current members keep access.
                </p>
              </>
            )}
            {mode === "list" && (
              <>
                <h2>{selected.name} · Members</h2>
                {members.map((m, i) => (
                  <div className="member" key={i}>
                    {m.name}
                    <small>{m.role}</small>
                  </div>
                ))}
              </>
            )}
            <div className="actions">
              {mode !== "list" && (
                <button className="primary" disabled={busy}>
                  {busy
                    ? "Working…"
                    : {
                        create: "Create",
                        join: "Join",
                        rotate: "Replace code",
                      }[mode]}
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => switchMode("")}
              >
                {mode === "list" ? "Close" : "Cancel"}
              </button>
            </div>
          </form>
        )}
        {error && <p role="alert">{error}</p>}
        {!mode && (
          <div className="line sub">
            <span>
              {rooms === null
                ? "Loading…"
                : rooms.length + " classroom" + (rooms.length === 1 ? "" : "s")}
            </span>
            <button
              disabled={busy}
              onClick={() => {
                setError("");
                setRefresh((n) => n + 1);
              }}
            >
              Refresh
            </button>
          </div>
        )}
        {!mode && rooms?.length === 0 && (
          <article className="empty">
            <h2>Find your class</h2>
            <p>
              Ask your class representative for a code, or create a classroom to
              invite your classmates.
            </p>
          </article>
        )}
        {!mode && (
          <div className="cards">
            {rooms?.map((r) => (
              <article className="room" key={r.id}>
                <div className="line">
                  <b className="badge">{r.name.slice(0, 2).toUpperCase()}</b>
                  <small>{r.role === "ADMIN" ? "Admin" : "Student"}</small>
                </div>
                <h2>{r.name}</h2>
                <p>{r.description}</p>
                <div className="line bottom">
                  <button
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        const { data } = await api.get("/" + r.id + "/members");
                        switchMode("list", r);
                        setMembers(data.members);
                      })
                    }
                  >
                    {r._count.memberships}{" "}
                    {r._count.memberships === 1 ? "member" : "members"}
                  </button>
                  {r.role === "ADMIN" && (
                    <button
                      disabled={busy || !!invite}
                      onClick={() => switchMode("rotate", r)}
                    >
                      New code
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
