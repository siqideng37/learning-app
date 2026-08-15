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
    <main className="login-page">
      <div className="login-card">
        <h1 className="login-title">Knowledge Graph</h1>
        <p className="login-subtitle">Sign in to keep learning</p>
        <form onSubmit={submit}>
          <label className="login-label" htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="login-input"
            autoFocus
          />
          <button type="submit" className="login-button">Enter</button>
          {error && <p className="error">Wrong password.</p>}
        </form>
      </div>
    </main>
  );
}
