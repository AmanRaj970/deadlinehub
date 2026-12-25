import axios from "axios";
import { useState } from "react";
const base = (
  import.meta.env.VITE_API_URL || "http://localhost:5000/api/auth"
).replace(/\/auth\/?$/, "/classes");

export default function Completion({ item, roomId, onSaved, compact = false }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const done = Boolean(item.completedAt);
  const label =
    (done ? "Undo completion" : "Mark complete") + " · " + item.title;
  async function save() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await axios.post(
        base + "/" + roomId + "/deadlines/" + item.id + "/progress",
        { completed: !done },
        { withCredentials: true, timeout: 12000 },
      );
      onSaved(data.completedAt);
    } catch (e) {
      if (e.response?.status === 401) window.location.replace("/login");
      else
        setError(
          e.response?.data?.error ||
            "Could not confirm the change. Refresh and retry.",
        );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className={
          "completion " + (done ? "done " : "") + (compact ? "tiny" : "full")
        }
        onClick={save}
        disabled={busy}
        title={label}
        aria-label={label}
      >
        <span aria-hidden="true">{busy ? "…" : done ? "✓" : ""}</span>
        {!compact && (done ? "Undo completion" : "Mark complete")}
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
