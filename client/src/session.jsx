import axios from "axios";
import { createContext, useContext, useEffect, useState } from "react";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api/auth",
  withCredentials: true,
  timeout: 10000,
});

const Session = createContext(null);
export const useSession = () => useContext(Session);

export function SessionProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState("loading");
  const [attempt, retry] = useState(0);
  const [expired, setExpired] = useState(false);
  const id = user?.id;

  useEffect(() => {
    let active = true;
    let serial = 0;
    async function check() {
      const current = ++serial;
      try {
        const { data } = await api.get("/me");
        if (!active || current !== serial) return;
        if (!data?.user?.id) throw Error("Unexpected response");
        setUser(data.user);
        setStatus("ready");
      } catch (e) {
        if (!active || current !== serial) return;
        if (e.response?.status === 401) {
          if (id) setExpired(true);
          setUser(null);
          setStatus("ready");
        } else setStatus("offline");
      }
    }
    check();
    const timer = id && window.setInterval(check, 60000);
    window.addEventListener("focus", check);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [id, attempt]);

  async function login(values) {
    const { data } = await api.post("/login", values);
    if (!data?.user?.id) throw Error("Unexpected response");
    setExpired(false);
    setUser(data.user);
  }
  async function logout() {
    await api.post("/logout", {});
    setExpired(false);
    setUser(null);
  }
  if (status === "loading") return <p role="status">Checking your session…</p>;
  if (status === "offline")
    return (
      <section role="alert">
        <h1>Connection lost</h1>
        <p>Check that the DeadlineHub server is running, then try again.</p>
        <button
          onClick={() => {
            setStatus("loading");
            retry((n) => n + 1);
          }}
        >
          Try again
        </button>
      </section>
    );
  return (
    <Session.Provider
      value={{
        user,
        expired,
        login,
        logout,
        register: (values) => api.post("/register", values),
      }}
    >
      {children}
    </Session.Provider>
  );
}
