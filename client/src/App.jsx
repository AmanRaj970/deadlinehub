import { useState } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Link,
  useNavigate,
  useLocation,
} from "react-router-dom";
import { SessionProvider, useSession } from "./session";

function Form({ create = false }) {
  const { user, login, register, expired } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [show, setShow] = useState(false);
  if (user) return <Navigate replace to="/dashboard" />;
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(e.currentTarget));
    if (create && !values.name.trim()) return setError("Enter your name.");
    if (
      [...values.password].length < 15 ||
      new TextEncoder().encode(values.password).length > 72
    )
      return setError(
        "Your password must have at least 15 characters and fit within 72 bytes.",
      );
    setBusy(true);
    setError("");
    try {
      if (create) {
        await register(values);
        navigate("/login", { replace: true, state: { created: true } });
      } else await login(values);
    } catch (err) {
      const messages = {
        400: "Check your email and password format.",
        401: "Incorrect email or password.",
        409: "That email is already registered. Log in instead.",
        429: "Too many attempts. Try again in 15 minutes.",
      };
      setError(
        messages[err.response?.status] ||
          "Could not reach the service. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  const action = create ? "Create account" : "Log in";
  return (
    <section>
      <h1>{create ? "Create your account" : "Welcome back"}</h1>
      <p>
        {create
          ? "Set up your student profile."
          : "Log in to your DeadlineHub account."}
      </p>
      {!create && location.state?.created && (
        <p className="success" role="status">
          Account created. Log in to continue.
        </p>
      )}
      {!create && expired && !location.state?.created && (
        <p role="alert">Session ended. Please log in again.</p>
      )}
      <form onSubmit={submit}>
        {create && (
          <>
            <label htmlFor="name">Full name</label>
            <input
              id="name"
              name="name"
              autoComplete="name"
              maxLength="100"
              required
            />
          </>
        )}
        <label htmlFor="email">Email address</label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          placeholder="you@college.edu"
          required
          maxLength="255"
        />
        <label htmlFor="password">Password</label>
        <div className="password">
          <input
            id="password"
            name="password"
            type={show ? "text" : "password"}
            autoComplete={create ? "new-password" : "current-password"}
            required
          />
          <button
            type="button"
            aria-label={show ? "Hide password" : "Show password"}
            onClick={() => setShow(!show)}
          >
            {show ? "Hide" : "Show"}
          </button>
        </div>
        {create && <small>At least 15 characters, up to 72 UTF-8 bytes.</small>}
        {error && <p role="alert">{error}</p>}
        <button disabled={busy}>{busy ? "Please wait…" : action}</button>
      </form>
      <footer>
        {create ? "Already registered?" : "New to DeadlineHub?"}{" "}
        <Link to={create ? "/login" : "/register"}>
          {create ? "Log in" : "Create account"}
        </Link>
      </footer>
    </section>
  );
}

function Dashboard() {
  const { user, logout } = useSession();
  const [failed, setFailed] = useState(false);
  if (!user) return <Navigate replace to="/login" />;
  return (
    <section>
      <span className="tag">Student dashboard</span>
      <h1>Hi, {user.name}</h1>
      <p>Signed in as {user.email}</p>
      <article>
        <strong>Your classrooms</strong>
        <p>Classroom invitations and shared deadlines are coming next.</p>
      </article>
      {failed && <p role="alert">Logout failed. Please try again.</p>}
      <button onClick={() => logout().catch(() => setFailed(true))}>
        Log out
      </button>
    </section>
  );
}

function Planner() {
  return (
    <aside>
      <header>
        <b aria-hidden="true">✓</b>DeadlineHub
      </header>
      <div className="art" aria-hidden="true">
        <div className="paper">
          <strong>THIS WEEK</strong>
          <div className="grid">
            {Array.from({ length: 21 }, (_, i) => (
              <i key={i}>{i === 10 ? "✓" : i + 1}</i>
            ))}
          </div>
        </div>
        <span className="star">✳</span>
        <span className="pencil" />
      </div>
      <div className="caption">
        One place for your
        <br />
        class deadlines.
      </div>
    </aside>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Planner />
      <main>
        <SessionProvider>
          <Routes>
            <Route path="/register" element={<Form key="register" create />} />
            <Route path="/login" element={<Form key="login" />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="*" element={<Navigate replace to="/dashboard" />} />
          </Routes>
        </SessionProvider>
      </main>
    </BrowserRouter>
  );
}
