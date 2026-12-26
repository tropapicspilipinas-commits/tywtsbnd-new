// Turns one recording into a tall video for posting: the title, and the white line moving with the voice.
// Everything happens in this browser. The recording is not sent anywhere.
import { mp4, type Sample } from "./mp4";

const W = 1080;
const H = 1920;
const FPS = 30;
const RATE = 48000;
const VIDEO = { codec: "avc1.42e028", width: W, height: H, bitrate: 5_000_000, framerate: FPS };
const SOUND = { codec: "mp4a.40.2", sampleRate: RATE, numberOfChannels: 2, bitrate: 128_000 };

const LEFT = 80;
const RIGHT = W - 80;
const MID = 1100;
const TALL = 210;
const BARS = 110; // how many fit across
const STEP = 0.045; // seconds per bar, same speed as the recorder

export async function canMakeVideo() {
  if (typeof VideoEncoder === "undefined" || typeof AudioEncoder === "undefined") return false;
  const [v, a] = await Promise.all([VideoEncoder.isConfigSupported(VIDEO), AudioEncoder.isConfigSupported(SOUND)]);
  return Boolean(v.supported && a.supported);
}

function loudness(data: Float32Array) {
  const size = RATE * STEP;
  const raw = Array.from({ length: Math.ceil(data.length / size) }, (_, i) => {
    let m = 0;
    for (let j = Math.floor(i * size); j < (i + 1) * size; j += 4) m = Math.max(m, Math.abs(data[j] || 0));
    return m;
  });
  const top = raw.reduce((a, b) => Math.max(a, b), 0.02);
  return raw.map((v) => v / top);
}

function grainTile() {
  const tile = new OffscreenCanvas(256, 256);
  const pen = tile.getContext("2d")!;
  const image = pen.createImageData(256, 256);
  for (let i = 0; i < image.data.length; i += 4) {
    const v = Math.random() * 255;
    image.data.set([v, v * 0.97, v * 0.9, Math.random() * 150], i);
  }
  pen.putImageData(image, 0, 0);
  return tile;
}

async function artist(font: string, bars: number[]) {
  const title = new Image();
  title.src = "/title.png";
  await title.decode();
  await document.fonts.load(`44px ${font}`);
  const canvas = new OffscreenCanvas(W, H);
  const pen = canvas.getContext("2d", { alpha: false })!;
  const grain = pen.createPattern(grainTile(), "repeat")!;
  const gap = (RIGHT - LEFT) / BARS;
  let shift = new DOMMatrix();

  return (frame: number) => {
    const now = frame / FPS / STEP;
    pen.fillStyle = "#000";
    pen.fillRect(0, 0, W, H);
    pen.drawImage(title, 90, 430, 900, 360);
    pen.fillStyle = "#a19d93";
    pen.font = `44px ${font}`;
    pen.textAlign = "center";
    pen.fillText("/ voicemails", W / 2, 800);

    // The newest sound is on the right and slides left.
    pen.save();
    pen.beginPath();
    pen.rect(LEFT, 0, RIGHT - LEFT, H);
    pen.clip();
    pen.strokeStyle = "#dedad0";
    pen.lineWidth = 4;
    pen.lineJoin = "round";
    pen.beginPath();
    pen.moveTo(LEFT - gap, MID);
    for (let i = Math.max(-1, Math.floor(now) - BARS - 1); i <= now; i++) {
      const v = bars[i] ?? 0;
      pen.lineTo(RIGHT - (now - i) * gap, MID + (i % 2 ? 1 : -1) * Math.max(1, v * TALL));
    }
    pen.stroke();
    pen.restore();

    if (frame % 5 === 0) shift = new DOMMatrix().translate(Math.random() * 256, Math.random() * 256);
    grain.setTransform(shift);
    pen.globalAlpha = 0.24;
    pen.fillStyle = grain;
    pen.fillRect(0, 0, W, H);
    pen.globalAlpha = 1;
    return canvas;
  };
}

export async function makeVideo(file: ArrayBuffer, font: string, onProgress: (percent: number) => void) {
  const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(file);
  const left = sound.getChannelData(0);
  const right = sound.getChannelData(sound.numberOfChannels > 1 ? 1 : 0);
  const draw = await artist(font, loudness(left));

  let broken: (e: Error) => void;
  const failed = new Promise<never>((_, reject) => (broken = reject));
  failed.catch(() => {});
  const picture: Sample[] = [];
  const voice: Sample[] = [];
  let avcC: Uint8Array | null = null;
  const keep = (list: Sample[], chunk: EncodedVideoChunk | EncodedAudioChunk) => {
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    list.push({ data, key: chunk.type === "key" });
  };
  const video = new VideoEncoder({
    output: (chunk, meta) => {
      const d = meta?.decoderConfig?.description;
      if (d) avcC = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice() : new Uint8Array(d).slice();
      keep(picture, chunk);
    },
    error: (e) => broken(e),
  });
  const audio = new AudioEncoder({ output: (chunk) => keep(voice, chunk), error: (e) => broken(e) });

  try {
    video.configure(VIDEO);
    audio.configure(SOUND);
    for (let at = 0; at < left.length; at += RATE) {
      const n = Math.min(RATE, left.length - at);
      const planes = new Float32Array(n * 2);
      planes.set(left.subarray(at, at + n), 0);
      planes.set(right.subarray(at, at + n), n);
      const piece = new AudioData({
        format: "f32-planar",
        sampleRate: RATE,
        numberOfFrames: n,
        numberOfChannels: 2,
        timestamp: Math.round((at / RATE) * 1e6),
        data: planes,
      });
      audio.encode(piece);
      piece.close();
    }
    const frames = Math.ceil(sound.duration * FPS);
    for (let i = 0; i < frames; i++) {
      const frame = new VideoFrame(draw(i), { timestamp: Math.round((i / FPS) * 1e6), duration: Math.round(1e6 / FPS) });
      video.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
      frame.close();
      while (video.encodeQueueSize > 8) {
        await Promise.race([failed, new Promise((next) => video.addEventListener("dequeue", next, { once: true }))]);
      }
      if (i % 15 === 0) onProgress(Math.floor((i / frames) * 100));
    }
    await Promise.race([failed, Promise.all([video.flush(), audio.flush()])]);
    if (!avcC || picture.length !== frames || !voice.length) throw new Error("incomplete video");
    return mp4(picture, avcC, voice, W, H, FPS);
  } finally {
    if (video.state !== "closed") video.close();
    if (audio.state !== "closed") audio.close();
  }
}
