"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface Suggestion {
  id: string;
  newNodeName: string;
  relatedNodeName: string;
  reason: string;
}

export function ConnectionsInbox() {
  const router = useRouter();
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);

  useEffect(() => {
    fetch("/api/suggestions").then((r) => r.json()).then(setSuggestions).catch(() => setSuggestions([]));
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
