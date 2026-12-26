// Packs H.264 video and AAC sound (48 kHz, stereo) into one MP4 file. No library needed.
export type Sample = { data: Uint8Array; key: boolean };
type Track = { samples: Sample[]; scale: number; step: number; entry: Uint8Array; media: Uint8Array; handler: string };

const RATE = 48000;
const AAC_FRAME = 1024;
const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000];

function join(parts: Uint8Array[]) {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  return all;
}
const u8 = (...v: number[]) => Uint8Array.from(v);
const u16 = (...v: number[]) => u8(...v.flatMap((n) => [n >> 8, n & 255]));
const u32 = (...v: number[]) => {
  const view = new DataView(new ArrayBuffer(v.length * 4));
  v.forEach((n, i) => view.setUint32(i * 4, n));
  return new Uint8Array(view.buffer);
};
const text = (t: string) => new TextEncoder().encode(t);
const box = (type: string, ...parts: Uint8Array[]) => {
  const body = join(parts);
  return join([u32(body.length + 8), text(type), body]);
};

/** One chunk per second of each track, so players can stream it. */
function chunks(t: Track) {
  const size = Math.round(t.scale / t.step);
  const list: Sample[][] = [];
  for (let i = 0; i < t.samples.length; i += size) list.push(t.samples.slice(i, i + size));
  return list;
}

function trak(t: Track, id: number, offsets: number[], width: number, height: number) {
  const length = t.samples.length * t.step;
  const keys = t.samples.flatMap((x, i) => (x.key ? [i + 1] : []));
  const runs = chunks(t).map((c, i) => [i + 1, c.length, 1]);
  const video = t.handler === "vide";
  return box(
    "trak",
    box("tkhd", u32(3, 0, 0, id, 0, Math.round((length / t.scale) * 1000), 0, 0), u16(0, 0, video ? 0 : 0x100, 0), u32(...MATRIX, width * 65536, height * 65536)),
    box(
      "mdia",
      box("mdhd", u32(0, 0, 0, t.scale, length), u16(0x55c4, 0)),
      box("hdlr", u32(0, 0), text(t.handler), u32(0, 0, 0), u8(0)),
      box(
        "minf",
        t.media,
        box("dinf", box("dref", u32(0, 1), box("url ", u32(1)))),
        box(
          "stbl",
          box("stsd", u32(0, 1), t.entry),
          box("stts", u32(0, 1, t.samples.length, t.step)),
          ...(video ? [box("stss", u32(0, keys.length, ...keys))] : []),
          box("stsc", u32(0, runs.length, ...runs.flat())),
          box("stsz", u32(0, 0, t.samples.length, ...t.samples.map((x) => x.data.length))),
          box("stco", u32(0, offsets.length, ...offsets))
        )
      )
    )
  );
}

export function mp4(video: Sample[], avcC: Uint8Array, sound: Sample[], width: number, height: number, fps: number) {
  const tracks: Track[] = [
    {
      samples: video,
      scale: fps * 512,
      step: 512,
      handler: "vide",
      media: box("vmhd", u32(1, 0, 0)),
      entry: box(
        "avc1",
        u32(0), u16(0, 1), u32(0, 0, 0, 0), u16(width, height), u32(0x480000, 0x480000, 0), u16(1),
        new Uint8Array(32), u16(24, 0xffff),
        box("avcC", avcC)
      ),
    },
    {
      samples: sound,
      scale: RATE,
      step: AAC_FRAME,
      handler: "soun",
      media: box("smhd", u32(0, 0)),
      entry: box(
        "mp4a",
        u32(0), u16(0, 1), u32(0, 0), u16(2, 16, 0, 0), u32(RATE * 65536),
        // 0x11 0x90 means AAC-LC, 48 kHz, two channels
        box("esds", u32(0), u8(3, 25, 0, 0, 0, 4, 17, 0x40, 0x15, 0, 0, 0), u32(0, 0), u8(5, 2, 0x11, 0x90, 6, 1, 2))
      ),
    },
  ];
  const cut = tracks.map(chunks);
  const order = Array.from({ length: Math.max(...cut.map((c) => c.length)) }, (_, i) => cut.map((c) => c[i] ?? [])).flat();

  const head = box("ftyp", text("isom"), u32(512), text("isomiso2avc1mp41"));
  const seconds = Math.max(...tracks.map((t) => (t.samples.length * t.step) / t.scale));
  const moov = (start: number) => {
    const offsets: number[][] = [[], []];
    let at = start;
    order.forEach((chunk, i) => {
      if (chunk.length) offsets[i % 2].push(at);
      for (const x of chunk) at += x.data.length;
    });
    return box(
      "moov",
      box("mvhd", u32(0, 0, 0, 1000, Math.round(seconds * 1000), 0x10000), u16(0x100, 0), u32(0, 0, ...MATRIX, 0, 0, 0, 0, 0, 0, 3)),
      trak(tracks[0], 1, offsets[0], width, height),
      trak(tracks[1], 2, offsets[1], 0, 0)
    );
  };
  // The index has the same size whatever the offsets are, so measure it first.
  const index = moov(head.length + moov(0).length + 8);
  const data = order.flat().map((x) => x.data);
  const total = data.reduce((n, d) => n + d.length, 8);
  return new Blob([head, index, u32(total), text("mdat"), ...data] as BlobPart[], { type: "video/mp4" });
}
