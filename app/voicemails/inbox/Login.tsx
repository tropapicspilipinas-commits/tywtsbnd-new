"use client";

import { useState, type FormEvent } from "react";
import { post } from "../post";
import s from "../voicemails.module.css";

export default function Login({ closed = false }: { closed?: boolean }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function signIn(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const { ok, status } = await post("/api/voicemails-inbox/login", { password });
    if (ok) return location.reload();
    setBusy(false);
    setError(
      status === 401
        ? "That password is not correct."
        : status === 429
          ? "Too many attempts. Please wait 15 minutes."
          : "Something went wrong. Please try again."
    );
  }

  return (
    <main className={s.main}>
      <div className={`${s.page} ${s.inbox}`}>
        <h1>Voicemail inbox</h1>
        {closed ? (
          <p>The inbox is not set up yet. Its settings need to be added in Vercel.</p>
        ) : (
          <form onSubmit={signIn}>
            <label htmlFor="password">Password</label>
            <input
              id="password"
              className={s.code}
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <p className={s.error} role="alert">{error}</p>
            <button className={s.box} disabled={busy}>Sign in</button>
          </form>
        )}
      </div>
    </main>
  );
}
