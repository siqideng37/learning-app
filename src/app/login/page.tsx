"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState(false);
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(false);
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (res.ok) router.replace("/");
    else setError(true);
  }

  return (
    <main style={{ maxWidth: 320, margin: "20vh auto", padding: 16 }}>
      <h1>Sign in</h1>
      <form onSubmit={submit}>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          style={{ width: "100%", padding: 8 }}
          autoFocus
        />
        <button type="submit" style={{ marginTop: 8, width: "100%", padding: 8 }}>
          Enter
        </button>
        {error && <p style={{ color: "crimson" }}>Wrong password.</p>}
      </form>
    </main>
  );
}
