"use client";

import { useRef, useState } from "react";
import type { PublicRecording } from "../lib/voicemails";
import { clock } from "./engine";
import { post } from "./post";
import Wave from "./Wave";
import s from "./voicemails.module.css";

export default function Shared({ recordings }: { recordings: PublicRecording[] }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [current, setCurrent] = useState("");
  const [error, setError] = useState("");

  async function toggle(id: string) {
    const player = audio.current!;
    player.pause();
    if (id === current) return setCurrent("");
    setCurrent(id);
    setError("");
    const { ok, data } = await post("/api/voicemails/play", { id });
    try {
      if (!ok) throw new Error();
      player.src = String(data.url);
      await player.play();
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      setCurrent("");
      setError("This recording is no longer available.");
    }
  }

  return (
    <section className={s.shared} aria-labelledby="shared">
      <h2 id="shared">Shared recordings</h2>
      <audio ref={audio} onEnded={() => setCurrent("")} />
      <p className={s.error} role="alert">{error}</p>
      <ul>
        {recordings.map((r, i) => (
          <li key={r.id} data-on={r.id === current}>
            <button
              className={s.box}
              onClick={() => toggle(r.id)}
              aria-label={`${r.id === current ? "Stop" : "Play"} recording ${i + 1}, ${clock(r.seconds)}`}
            >
              {r.id === current ? "Stop" : "Play"}
            </button>
            <Wave peaks={r.peaks} />
            <span>{clock(r.seconds)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
