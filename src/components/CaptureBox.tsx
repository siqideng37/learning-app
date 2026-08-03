"use client";
import { useState } from "react";
import { CaptureResults } from "./CaptureResults";

type Mode = "capture" | "note";

export function CaptureBox() {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<Mode>("capture");
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<Parameters<typeof CaptureResults>[0]["summary"] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!text.trim()) return;
    setBusy(true); setError(null); setSummary(null);
    try {
      const res = await fetch("/api/capture", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, mode }),
      });
      if (!res.ok) throw new Error(`Capture failed (${res.status})`);
      setSummary(await res.json());
      setText("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="capture">
      <div className="mode-toggle">
        <button className={mode === "capture" ? "on" : ""} onClick={() => setMode("capture")}>Capture</button>
        <button className={mode === "note" ? "on" : ""} onClick={() => setMode("note")}>Note</button>
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={mode === "capture" ? "Paste what you learned…" : "Write your own thought…"}
        rows={4}
        disabled={busy}
      />
      <button className="submit" onClick={submit} disabled={busy || !text.trim()}>
        {busy ? "Thinking…" : "Add to graph"}
      </button>
      {error && <p className="error">{error}</p>}
      {summary && <CaptureResults summary={summary} />}
    </section>
  );
}
