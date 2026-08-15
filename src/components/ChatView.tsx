"use client";
import { useEffect, useState, useCallback } from "react";
import { ThreadHistory } from "./ThreadHistory";
import { CaptureResults } from "./CaptureResults";

type Mode = "ask" | "capture";
interface Msg { role: "user" | "assistant"; content: string; }
interface ThreadRow { id: string; title: string; }
type Summary = Parameters<typeof CaptureResults>[0]["summary"];

export function ChatView() {
  const [threads, setThreads] = useState<ThreadRow[]>([]);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [captures, setCaptures] = useState<Summary[]>([]);
  const [mode, setMode] = useState<Mode>("ask");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadThreads = useCallback(async () => {
    const res = await fetch("/api/threads");
    if (res.ok) setThreads(await res.json());
  }, []);

  useEffect(() => { void loadThreads(); }, [loadThreads]);

  // A seeded question (e.g. from the Connections inbox's "Explore" action)
  // arrives as ?seed=... — pre-fill it once, then strip it from the URL.
  // Read directly from window.location instead of useSearchParams() so this
  // one-shot mount-time read doesn't require a Suspense boundary, and use
  // history.replaceState instead of a router navigation so it doesn't clobber
  // other query params or force a Next.js navigation for a plain URL cleanup.
  useEffect(() => {
    const seed = new URLSearchParams(window.location.search).get("seed");
    if (!seed) return;
    setText(seed);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function openThread(id: string) {
    setThreadId(id);
    setCaptures([]);
    const res = await fetch(`/api/threads/${id}`);
    setMessages(res.ok ? (await res.json()).messages : []);
  }

  function newThread() {
    setThreadId(null);
    setMessages([]);
    setCaptures([]);
  }

  async function deleteThread(id: string) {
    if (!confirm("Delete this thread?")) return;
    const res = await fetch(`/api/threads/${id}`, { method: "DELETE" });
    if (!res.ok) { setError(`Delete failed (${res.status})`); return; }
    if (id === threadId) newThread();
    await loadThreads();
  }

  async function send() {
    if (!text.trim() || busy) return;
    const input = text;
    setText("");
    setBusy(true);
    setError(null);
    try {
      if (mode === "capture") {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ threadId, mode: "capture", text: input }),
        });
        if (!res.ok) { setError(`Capture failed (${res.status})`); return; }
        const summary: Summary & { threadId: string } = await res.json();
        setThreadId(summary.threadId);
        setCaptures((c) => [...c, summary]);
        await loadThreads();
        return;
      }

      // Ask: show the user message + an empty assistant bubble, then stream.
      setMessages((m) => [...m, { role: "user", content: input }, { role: "assistant", content: "" }]);
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ threadId, mode: "ask", text: input }),
      });
      if (!res.ok) {
        setError(`Ask failed (${res.status})`);
        setMessages((m) => m.slice(0, -1)); // drop the empty assistant placeholder
        return;
      }
      const newId = res.headers.get("x-thread-id");
      if (newId) setThreadId(newId);
      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      if (reader) {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          setMessages((m) => {
            const copy = m.slice();
            copy[copy.length - 1] = { role: "assistant", content: copy[copy.length - 1].content + chunk };
            return copy;
          });
        }
      }
      await loadThreads();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      // if an empty assistant bubble is dangling from a failed ask, drop it
      setMessages((m) =>
        m.length && m[m.length - 1].role === "assistant" && m[m.length - 1].content === "" ? m.slice(0, -1) : m,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="chat">
      <ThreadHistory
        threads={threads}
        activeId={threadId}
        onSelect={openThread}
        onNew={newThread}
        onDelete={deleteThread}
      />
      <div className="conversation">
        <div className="messages">
          {messages.map((m, i) => (
            <div key={i} className={`msg ${m.role}`}>{m.content || (m.role === "assistant" ? "…" : "")}</div>
          ))}
          {captures.map((s, i) => (
            <div key={`cap-${i}`} className="msg capture-note"><CaptureResults summary={s} /></div>
          ))}
        </div>
        <div className="composer">
          <div className="mode-toggle">
            <button className={mode === "ask" ? "on" : ""} onClick={() => setMode("ask")}>Ask</button>
            <button className={mode === "capture" ? "on" : ""} onClick={() => setMode("capture")}>Capture</button>
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={mode === "ask" ? "Ask a question…" : "Paste what you learned…"}
            rows={3}
            disabled={busy}
          />
          {error && <p className="error">{error}</p>}
          <button className="send" onClick={send} disabled={busy || !text.trim()}>
            {busy ? "…" : mode === "ask" ? "Ask" : "Add to graph"}
          </button>
        </div>
      </div>
    </div>
  );
}
