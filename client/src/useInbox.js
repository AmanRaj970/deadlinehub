import { useState, useEffect, useRef } from "react";
import axios from "axios";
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
        if (!controller.signal.aborted && seq === serial.current) {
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
