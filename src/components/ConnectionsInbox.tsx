"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface Suggestion {
  id: string;
  newNodeName: string;
  relatedNodeName: string;
  reason: string;
}

type Status = "loading" | "ready" | "error";

export function ConnectionsInbox() {
  const router = useRouter();
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [status, setStatus] = useState<Status>("loading");

  useEffect(() => {
    fetch("/api/suggestions")
      .then((r) => {
        if (!r.ok) throw new Error(`Request failed (${r.status})`);
        return r.json();
      })
      .then((body) => {
        if (!Array.isArray(body)) throw new Error("Unexpected response shape");
        setSuggestions(body);
        setStatus("ready");
      })
      .catch(() => setStatus("error"));
  }, []);

  async function dismiss(id: string) {
    setSuggestions((s) => s.filter((x) => x.id !== id));
    await fetch(`/api/suggestions/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "dismissed" }),
    });
  }

  async function explore(s: Suggestion) {
    setSuggestions((prev) => prev.filter((x) => x.id !== s.id));
    await fetch(`/api/suggestions/${s.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "explored" }),
    });
    const question = `How are ${s.newNodeName} and ${s.relatedNodeName} related — ${s.reason}?`;
    router.push(`/?seed=${encodeURIComponent(question)}`);
  }

  if (status === "loading") {
    return null;
  }

  if (status === "error") {
    return <p className="subtle">Couldn't load connections — try refreshing.</p>;
  }

  if (suggestions.length === 0) {
    return <p className="subtle">No new connections yet — check back after you learn something new.</p>;
  }

  return (
    <ul className="suggestions">
      {suggestions.map((s) => (
        <li key={s.id} className="suggestion">
          <p>
            <strong>{s.newNodeName}</strong> — {s.reason} → <strong>{s.relatedNodeName}</strong>
          </p>
          <div className="suggestion-actions">
            <button onClick={() => explore(s)}>Explore</button>
            <button onClick={() => dismiss(s.id)}>Dismiss</button>
          </div>
        </li>
      ))}
    </ul>
  );
}
