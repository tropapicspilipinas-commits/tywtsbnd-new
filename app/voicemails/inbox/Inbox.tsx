"use client";

import { useRef, useState } from "react";
import type { InboxRecording } from "../../lib/voicemails";
import { clock } from "../engine";
import { post } from "../post";
import Wave from "../Wave";
import { canMakeVideo, makeVideo } from "./video";
import s from "../voicemails.module.css";

const when = (date: string) =>
  new Date(date).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles" });

type Action = "play" | "video" | "download" | "publish" | "unpublish" | "delete";

export default function Inbox({ recordings }: { recordings: InboxRecording[] }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [list, setList] = useState(recordings);
  const [playing, setPlaying] = useState("");
  const [confirming, setConfirming] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [making, setMaking] = useState({ id: "", percent: 0 });

  const change = (id: string, values: Partial<InboxRecording>) =>
    setList((all) => all.map((r) => (r.id === id ? { ...r, ...values } : r)));

  async function act(r: InboxRecording, action: Action) {
    if (action === "delete" && confirming !== r.id) return setConfirming(r.id);
    setConfirming("");
    setError("");
    if (action === "play" || action === "delete") audio.current?.pause();
    if (action === "play" && playing === r.id) return setPlaying("");
    if (action === "video" && !(await canMakeVideo().catch(() => false)))
      return setError("This browser cannot make videos. Please open your inbox in Google Chrome on your Mac.");
    setBusy(r.id);
    const { ok, status, data } = await post("/api/voicemails-inbox/action", { id: r.id, action });
    setBusy("");
    if (status === 401) return location.reload();
    if (status === 404 || status === 409) {
      setError("This person changed or deleted their recording. The list has been updated.");
      return status === 404
        ? setList((all) => all.filter((x) => x.id !== r.id))
        : change(r.id, { mayShare: false, publishedAt: null });
    }
    if (!ok) return setError("That did not work. Please try again.");

    if (action === "publish") change(r.id, { publishedAt: new Date().toISOString() });
    if (action === "unpublish") change(r.id, { publishedAt: null });
    if (action === "delete") setList((all) => all.filter((x) => x.id !== r.id));
    if (action === "video") return saveVideo(r, String(data.url));
    if (action === "download") location.assign(String(data.url));
    if (action === "play") {
      change(r.id, { heardAt: r.heardAt ?? new Date().toISOString() });
      setPlaying(r.id);
      audio.current!.src = String(data.url);
      audio.current!.play().catch(() => {
        setPlaying("");
        setError("This recording could not be played in this browser.");
      });
    }
  }

  async function saveVideo(r: InboxRecording, url: string) {
    setMaking({ id: r.id, percent: 0 });
    try {
      const file = await fetch(url);
      if (!file.ok) throw new Error("recording not available");
      const font = getComputedStyle(audio.current!).fontFamily;
      const video = await makeVideo(await file.arrayBuffer(), font, (percent) => setMaking({ id: r.id, percent }));
      const link = document.createElement("a");
      link.href = URL.createObjectURL(video);
      link.download = `voicemail_${r.createdAt.slice(0, 10)}_${r.id.slice(0, 8)}.mp4`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    } catch (e) {
      console.error("voicemail inbox: could not make the video", e);
      setError("The video could not be made. Please try again.");
    } finally {
      setMaking({ id: "", percent: 0 });
    }
  }

  async function signOut() {
    await fetch("/api/voicemails-inbox/login", { method: "DELETE" });
    location.reload();
  }

  const group = (title: string, note: string, items: InboxRecording[]) => (
    <section className={s.shared}>
      <h2>{title} ({items.length})</h2>
      <p className={s.fine}>{note}</p>
      <ul>
        {items.map((r) => (
          <li key={r.id} className={s.item} data-on={r.id === playing}>
            <p>
              <span suppressHydrationWarning>{when(r.createdAt)}</span>, {clock(r.seconds)}
              {!r.heardAt && <strong className={s.tag}>New</strong>}
              {r.publishedAt && <strong className={s.tag}>On the website</strong>}
              {!r.mayShare && <strong className={s.tag}>Private, do not post</strong>}
            </p>
            <Wave peaks={r.peaks} />
            <div className={s.row}>
              <button className={s.box} disabled={busy === r.id} onClick={() => act(r, "play")}>
                {playing === r.id ? "Stop" : "Play"}
              </button>
              {r.mayShare && (
                <button className={s.box} disabled={busy === r.id} onClick={() => act(r, r.publishedAt ? "unpublish" : "publish")}>
                  {r.publishedAt ? "Take down" : "Publish"}
                </button>
              )}
              {r.mayShare && (
                <button className={s.box} disabled={busy === r.id || Boolean(making.id)} onClick={() => act(r, "video")}>
                  {making.id === r.id ? `Making video ${making.percent}%` : "Download video"}
                </button>
              )}
              <button className={s.box} disabled={busy === r.id} onClick={() => act(r, "download")}>Download audio</button>
              <button className={s.box} disabled={busy === r.id} onClick={() => act(r, "delete")}>
                {confirming === r.id ? "Confirm deletion" : "Delete"}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {!items.length && <p>Nothing here yet.</p>}
    </section>
  );

  return (
    <main className={s.main}>
      <div className={`${s.page} ${s.inbox}`}>
        <h1>Voicemail inbox</h1>
        <button className={s.box} onClick={signOut}>Sign out</button>
        <audio ref={audio} onEnded={() => setPlaying("")} />
        <p className={s.error} role="alert">{error}</p>
        {group("May be shared", "These people agreed to sharing without their name. Nothing appears on the website until you publish it.", list.filter((r) => r.mayShare))}
        {group("Private", "These people asked to keep their recording private. It cannot be published.", list.filter((r) => !r.mayShare))}
      </div>
    </main>
  );
}
