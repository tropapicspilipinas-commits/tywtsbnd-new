// Records, plays and draws one voicemail. No React in here.
export const BARS = 220;
export const MAX_SECONDS = 180;

export type Phase = "idle" | "wait" | "rec" | "review" | "play";
export type MicProblem = "missing" | "blocked" | "failed" | "short";

const RED = "#d8432f";
const WHITE = "#dedad0";
const DIM = "#5b5851";
const FORMATS = ["audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus", "audio/mp4", "audio/webm"];

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
export const clock = (s: number) =>
  `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;

export class Engine {
  phase: Phase = "idle";
  blob: Blob | null = null;
  seconds = 0;
  peaks: number[] = [];

  private audio: AudioContext | null = null;
  private meter: AnalyserNode | null = null;
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private source: AudioBufferSourceNode | null = null;
  private sound: AudioBuffer | null = null;
  private wave = new Uint8Array(512);
  private live: number[] = [];
  private run = 0;
  private startedAt = 0;
  private playedAt = 0;
  private pushedAt = 0;
  private frame = 0;
  private resize: ResizeObserver;
  private pen: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(
    private canvas: HTMLCanvasElement,
    private font: string,
    private onPhase: (phase: Phase) => void,
    private onProblem: (problem: MicProblem) => void
  ) {
    this.pen = canvas.getContext("2d")!;
    this.resize = new ResizeObserver(() => {
      const r = Math.min(3, devicePixelRatio || 1);
      this.w = canvas.clientWidth;
      this.h = canvas.clientHeight;
      canvas.width = this.w * r;
      canvas.height = this.h * r;
      this.pen.setTransform(r, 0, 0, r, 0, 0);
      this.draw();
    });
    this.resize.observe(canvas);
    const loop = () => {
      this.draw();
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  destroy() {
    this.run++;
    cancelAnimationFrame(this.frame);
    this.resize.disconnect();
    if (this.recorder?.state === "recording") {
      this.recorder.onstop = null;
      this.recorder.stop();
    }
    this.halt();
    this.closeMic();
    void this.audio?.close();
  }

  private set(phase: Phase) {
    this.phase = phase;
    this.onPhase(phase);
  }

  private context() {
    this.audio ??= new AudioContext();
    void this.audio.resume();
    return this.audio;
  }

  private closeMic() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.meter = null;
  }

  private halt() {
    if (!this.source) return;
    this.source.onended = null;
    this.source.stop();
    this.source = null;
  }

  clear() {
    this.run++;
    this.halt();
    this.blob = this.sound = null;
    this.seconds = 0;
    this.peaks = [];
    this.set("idle");
  }

  private fail(problem: MicProblem) {
    this.closeMic();
    this.clear();
    this.onProblem(problem);
  }

  async record() {
    this.halt();
    this.blob = this.sound = null;
    const run = ++this.run;
    this.set("wait");
    const audio = this.context();
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") throw new Error();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (run !== this.run) return stream.getTracks().forEach((t) => t.stop());
      this.stream = stream;
    } catch (e) {
      if (run === this.run) this.fail(e instanceof Error && e.name === "NotFoundError" ? "missing" : "blocked");
      return;
    }
    await pause(1500);
    if (run !== this.run) return;
    await this.tone(audio);
    if (run !== this.run || !this.stream) return;

    const chunks: Blob[] = [];
    const mimeType = FORMATS.find((f) => MediaRecorder.isTypeSupported(f));
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(this.stream, { mimeType, audioBitsPerSecond: 64000 });
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = () => void this.finish(new Blob(chunks, { type: recorder.mimeType }), run);
      recorder.start();
    } catch {
      return this.fail("failed");
    }
    this.recorder = recorder;
    this.meter = audio.createAnalyser();
    this.meter.fftSize = 512;
    audio.createMediaStreamSource(this.stream).connect(this.meter);
    this.live = [];
    this.startedAt = performance.now();
    this.set("rec");
  }

  stop() {
    if (this.recorder?.state !== "recording") return;
    this.set("wait");
    this.recorder.stop();
  }

  private async finish(blob: Blob, run: number) {
    this.closeMic();
    if (run !== this.run) return;
    try {
      const sound = await this.context().decodeAudioData(await blob.arrayBuffer());
      if (run !== this.run) return;
      if (sound.duration < 1) return this.fail("short");
      this.blob = blob;
      this.hold(sound, this.measure(sound));
    } catch {
      if (run === this.run) this.fail("failed");
    }
  }

  /** Opens a recording that was already submitted. */
  async load(file: ArrayBuffer, peaks: number[]) {
    this.clear();
    const run = this.run;
    const sound = await this.context().decodeAudioData(file);
    if (run === this.run) this.hold(sound, peaks);
  }

  private hold(sound: AudioBuffer, peaks: number[]) {
    this.sound = sound;
    this.seconds = sound.duration;
    this.peaks = peaks;
    this.set("review");
  }

  private measure(sound: AudioBuffer) {
    const data = sound.getChannelData(0);
    const size = Math.floor(data.length / BARS) || 1;
    const raw = Array.from({ length: BARS }, (_, i) => {
      let m = 0;
      for (let j = i * size; j < (i + 1) * size; j += 8) m = Math.max(m, Math.abs(data[j] || 0));
      return m;
    });
    const top = Math.max(0.02, ...raw);
    return raw.map((v) => Math.round((v / top) * 100));
  }

  play() {
    if (!this.sound) return;
    this.halt();
    const audio = this.context();
    this.source = audio.createBufferSource();
    this.source.buffer = this.sound;
    this.source.connect(audio.destination);
    this.source.onended = () => {
      this.source = null;
      this.set("review");
    };
    this.source.start();
    this.playedAt = audio.currentTime;
    this.set("play");
  }

  pause() {
    this.halt();
    this.set("review");
  }

  private tone(audio: AudioContext) {
    const o = audio.createOscillator();
    const g = audio.createGain();
    const t = audio.currentTime;
    o.frequency.value = 1000;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.14, t + 0.01);
    g.gain.setValueAtTime(0.14, t + 0.5);
    g.gain.linearRampToValueAtTime(0, t + 0.52);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + 0.55);
    return pause(620);
  }

  /* ---------- the white line ---------- */

  private line(color: string, points: [number, number][]) {
    const p = this.pen;
    p.strokeStyle = color;
    p.lineWidth = 1.4;
    p.lineJoin = "round";
    p.beginPath();
    points.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
    p.stroke();
  }

  private trace(peaks: number[], from: number, color: string) {
    const mid = this.h * 0.58;
    const gap = this.w / BARS;
    this.line(color, [
      [from, mid],
      ...peaks.map((v, i): [number, number] => [
        from + i * gap,
        mid + (i % 2 ? 1 : -1) * Math.max(0.4, (v / 100) * this.h * 0.36),
      ]),
      [from + peaks.length * gap, mid],
    ]);
  }

  private text(text: string, x: number, color: string, align: CanvasTextAlign) {
    this.pen.fillStyle = color;
    this.pen.textAlign = align;
    this.pen.font = `17px ${this.font}`;
    this.pen.fillText(text, x, 20);
  }

  private draw() {
    const { pen, w, h, phase } = this;
    if (!w) return;
    pen.clearRect(0, 0, w, h);
    const now = performance.now();
    const mid = h * 0.58;
    const recorded = (now - this.startedAt) / 1000;
    if (phase === "rec" && recorded >= MAX_SECONDS) return this.stop();
    const position = phase === "play" && this.audio ? Math.min(this.seconds, this.audio.currentTime - this.playedAt) : 0;

    const name = { idle: "Ready", wait: "Please wait", rec: "Recording", review: "Recording", play: "Playback" }[phase];
    const color = phase === "rec" ? RED : WHITE;
    const time = phase === "rec" ? MAX_SECONDS - recorded : phase === "play" ? position : this.seconds;
    this.text(phase === "review" ? "Ready to review" : name, 0, color, "left");
    this.text(clock(time), w, color, "right");

    if (phase === "rec" && this.meter) {
      if (now - this.pushedAt > 45) {
        this.pushedAt = now;
        this.meter.getByteTimeDomainData(this.wave);
        let loud = 0;
        for (const v of this.wave) loud = Math.max(loud, Math.abs(v - 128) / 128);
        this.live.push(Math.min(100, loud * 150));
        if (this.live.length > BARS) this.live.shift();
      }
      const from = w - this.live.length * (w / BARS);
      this.line(WHITE, [[0, mid], [from, mid]]);
      this.trace(this.live, from, WHITE);
    } else if (phase === "review" || phase === "play") {
      this.trace(this.peaks, 0, phase === "play" ? DIM : WHITE);
      if (phase === "play") {
        pen.save();
        pen.beginPath();
        pen.rect(0, 0, (position / this.seconds) * w, h);
        pen.clip();
        this.trace(this.peaks, 0, WHITE);
        pen.restore();
      }
    } else {
      const hiss: [number, number][] = [];
      for (let x = 0; x <= w; x += 3) hiss.push([x, mid + (this.still ? 0 : (Math.random() - 0.5) * 2.6)]);
      this.line(WHITE, hiss);
    }
  }
}
