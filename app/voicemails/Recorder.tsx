"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Engine, type MicProblem, type Phase } from "./engine";
import { post } from "./post";
import s from "./voicemails.module.css";

const START =
  "To leave a voicemail, press Record and begin speaking after the tone. Recordings may be up to three minutes long.";
const PROBLEMS: Record<MicProblem, string> = {
  missing: "No microphone was found on this device.",
  blocked:
    "Microphone access is unavailable. If you have just granted permission, please press Record again. If you opened this page inside Instagram or another app, please open it in your browser instead.",
  failed: "The recording was unsuccessful. Please try again.",
  short: "The recording was too short. Please try again.",
};
const failure = (status: number, code: unknown) =>
  status === 429
    ? "There have been too many attempts from this connection. Please try again later."
    : code === "full"
      ? "The archive cannot accept new recordings at the moment. Please try again another day."
      : "Something went wrong. Please check your connection and try again.";

type Opened = { number: string; mayShare: boolean; published: boolean };

export default function Recorder() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const handling = useRef<HTMLDialogElement>(null);
  const access = useRef<HTMLDialogElement>(null);
  const receipt = useRef<HTMLElement>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState(START);
  const [share, setShare] = useState(false);
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [number, setNumber] = useState("");
  const [copied, setCopied] = useState("Copy number");
  const [opened, setOpened] = useState<Opened | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState("");

  const recorded = phase === "review" || phase === "play";
  const unsent = phase === "rec" || (recorded && !opened);

  useEffect(() => {
    const el = canvas.current!;
    const e = new Engine(
      el,
      getComputedStyle(el).fontFamily,
      (next) => {
        setPhase(next);
        if (next === "rec") setMessage("Recording in progress. Press Stop when you have finished.");
      },
      (problem) => setMessage(PROBLEMS[problem])
    );
    engine.current = e;
    return () => e.destroy();
  }, []);

  useEffect(() => {
    if (!unsent) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [unsent]);

  useEffect(() => {
    if (number) receipt.current?.focus();
  }, [number]);

  function reset(text: string) {
    engine.current?.clear();
    setOpened(null);
    setConfirming(false);
    setShare(false);
    setAdult(false);
    setMessage(text);
  }

  function record() {
    if (phase === "rec") {
      setMessage("Your recording is complete. You may review it before submitting.");
      return engine.current?.stop();
    }
    reset("Please begin speaking after the tone.");
    setNumber("");
    void engine.current?.record();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const e = engine.current;
    if (!e?.blob || busy) return;
    if (phase === "play") e.pause();
    setBusy(true);
    setMessage("Submitting your recording. Please keep this page open.");
    const form = new FormData();
    form.set("audio", e.blob);
    form.set("seconds", e.seconds.toFixed(1));
    form.set("peaks", JSON.stringify(e.peaks));
    form.set("share", share ? "1" : "0");
    form.set("adult", adult ? "1" : "0");
    const { ok, status, data } = await post("/api/voicemails", form);
    setBusy(false);
    if (!ok) return setMessage(`${failure(status, data.error)} Your recording has not been submitted, but it is still here.`);
    reset("Thank you. Your recording has been received.");
    setCopied("Copy number");
    setNumber(String(data.number));
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(number);
      setCopied("Copied");
    } catch {
      setCopied("Please copy it by hand");
    }
  }

  function openAccess() {
    setCode("");
    setCodeError("");
    access.current?.showModal();
  }

  async function find(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (unsent || phase === "wait") return setCodeError("Please submit or erase your current recording first.");
    setBusy(true);
    setCodeError("");
    const { ok, status, data } = await post("/api/voicemails/open", { number: code });
    try {
      if (!ok) return setCodeError(status === 404 ? "No submission was found under that number." : failure(status, data.error));
      const file = await fetch(String(data.url));
      if (!file.ok) throw new Error();
      await engine.current?.load(await file.arrayBuffer(), data.peaks as number[]);
      setNumber("");
      setConfirming(false);
      setOpened({ number: code, mayShare: Boolean(data.mayShare), published: Boolean(data.published) });
      setMessage(`Submission ${code}`);
      access.current?.close();
    } catch {
      setCodeError("The recording could not be opened. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function manage(action: "delete" | "private" | "share") {
    if (!opened || busy) return;
    if (action === "delete" && !confirming) {
      setConfirming(true);
      return setMessage("This will permanently delete the submission. Press Confirm deletion to proceed.");
    }
    setBusy(true);
    const { ok, status, data } = await post("/api/voicemails/manage", { number: opened.number, action });
    setBusy(false);
    if (!ok) return setMessage(failure(status, data.error));
    if (action === "delete") return reset("The submission has been deleted. Its number is no longer valid.");
    setConfirming(false);
    setOpened({ ...opened, mayShare: action === "share", published: false });
    setMessage(action === "share" ? "The recording may now be shared." : "The recording is now private.");
  }

  function erase() {
    if (opened) return void manage("delete");
    reset("The recording has been erased.");
  }

  return (
    <>
      <section aria-label="Voice recorder">
        <canvas ref={canvas} className={s.line} role="img" aria-label="Graph of your voice" />
        <div className={s.row}>
          <button className={phase === "rec" ? `${s.box} ${s.red}` : s.box} onClick={record} disabled={phase === "wait" || busy}>
            {phase === "rec" ? "Stop" : phase === "wait" ? "Please wait" : opened ? "New recording" : recorded ? "Record again" : "Record"}
          </button>
          <button
            className={s.box}
            disabled={!recorded}
            onClick={() => (phase === "play" ? engine.current?.pause() : engine.current?.play())}
          >
            {phase === "play" ? "Stop" : "Play"}
          </button>
          <button className={s.box} disabled={!recorded || busy} onClick={erase}>
            {!opened ? "Erase" : confirming ? "Confirm deletion" : "Delete submission"}
          </button>
        </div>
        <p className={s.say} aria-live="polite">{message}</p>
      </section>

      {recorded && !opened && (
        <form className={s.part} onSubmit={submit}>
          <fieldset>
            <legend>Please indicate who may hear this recording.</legend>
            <label>
              <input type="radio" name="share" checked={!share} onChange={() => setShare(false)} />
              <span>This recording is to remain private.</span>
            </label>
            <label>
              <input type="radio" name="share" checked={share} onChange={() => setShare(true)} />
              <span>
                This recording may be shared publicly without my name. I understand that my real voice will be heard and
                that someone may recognize it.
              </span>
            </label>
          </fieldset>
          <label>
            <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} required />
            <span>I confirm that I am 18 years of age or older and have not named any other person.</span>
          </label>
          <button className={s.box} disabled={busy}>{busy ? "Submitting" : "Submit"}</button>
        </form>
      )}

      {opened && (
        <section className={s.part} aria-label="Your submission">
          <p>
            {opened.published
              ? "This recording is shared on this page."
              : opened.mayShare
                ? "This recording may be shared. It is not on this page at the moment."
                : "This recording is private."}
          </p>
          <button className={s.box} disabled={busy} onClick={() => manage(opened.mayShare ? "private" : "share")}>
            {opened.mayShare ? "Make private" : "Allow sharing"}
          </button>
          {!opened.mayShare && (
            <p className={s.fine}>
              If you allow sharing, your real voice may be heard publicly, without your name, and someone may recognize it.
            </p>
          )}
        </section>
      )}

      {number && (
        <section className={s.part} ref={receipt} tabIndex={-1} aria-label="Submission number">
          <p>Your submission number is</p>
          <p className={s.number}>{number}</p>
          <p>
            Please keep this number. It is the only way to listen to, change or delete your submission, and it cannot be
            recovered if it is lost.
          </p>
          <button className={s.box} onClick={copy}>{copied}</button>
        </section>
      )}

      <div className={s.links}>
        <button onClick={() => handling.current?.showModal()}>How recordings are handled</button>
        <button onClick={openAccess}>Access or delete a submission</button>
      </div>

      <dialog ref={handling} className={s.dialog} aria-labelledby="handling">
        <h2 id="handling">How recordings are handled</h2>
        <p>
          Every recording is heard by Geloy Concepcion first. Private recordings are never published. Recordings marked as
          shareable may be published on this website or in other parts of the project, such as its social media pages,
          without your name.
        </p>
        <p>
          No account is required, and you will not be asked for your name, email address or telephone number. You will be
          given a submission number, which lets you listen to, change or delete your recording at any time.
        </p>
        <p>
          Making a recording private or deleting it removes it from this website. Copies already posted elsewhere, or saved
          by other people, may remain.
        </p>
        <p>
          To prevent misuse, a scrambled form of your connection address is kept for about a day. It is not attached to your
          recording. The companies that host this website may keep their own technical records.
        </p>
        <button className={s.box} onClick={() => handling.current?.close()}>Close</button>
      </dialog>

      <dialog ref={access} className={s.dialog} aria-labelledby="access">
        <h2 id="access">Access or delete a submission</h2>
        <form onSubmit={find}>
          <label htmlFor="code">Please enter your submission number.</label>
          <input
            id="code"
            className={s.code}
            inputMode="numeric"
            autoComplete="off"
            placeholder="0000-0000-0000"
            value={code}
            onChange={(e) =>
              setCode(e.target.value.replace(/\D/g, "").slice(0, 12).replace(/(\d{4})(?=\d)/g, "$1-"))
            }
          />
          <p className={s.error} role="alert">{codeError}</p>
          <div className={s.row}>
            <button className={s.box} disabled={busy}>{busy ? "Opening" : "Open submission"}</button>
            <button type="button" className={s.box} onClick={() => access.current?.close()}>Close</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
