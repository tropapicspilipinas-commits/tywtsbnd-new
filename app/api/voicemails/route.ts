import { allow, db, isReady, MAX_BYTES, PEAKS, reply, save } from "../../lib/voicemails";

export async function POST(request: Request) {
  if (!isReady()) return reply({ error: "closed" }, 503);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES + 50_000) return reply({ error: "large" }, 413);
  try {
    if (!(await allow(request, "send", 20, 60))) return reply({ error: "wait" }, 429);

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return reply({ error: "invalid" }, 400);
    }
    const audio = form.get("audio");
    const seconds = Math.round(Number(form.get("seconds")) * 10) / 10;
    let peaks: unknown;
    try {
      peaks = JSON.parse(String(form.get("peaks")));
    } catch {
      peaks = null;
    }
    const peaksOk =
      Array.isArray(peaks) &&
      peaks.length === PEAKS &&
      peaks.every((p) => Number.isInteger(p) && p >= 0 && p <= 100);
    if (form.get("adult") !== "1" || !(audio instanceof Blob) || !(seconds >= 0.5 && seconds <= 190) || !peaksOk)
      return reply({ error: "invalid" }, 400);
    if (audio.size > MAX_BYTES) return reply({ error: "large" }, 413);

    const room = await db().rpc("voicemail_has_room");
    if (room.error) throw room.error;
    if (!room.data) return reply({ error: "full" }, 507);

    const bytes = new Uint8Array(await audio.arrayBuffer());
    const number = await save(bytes, seconds, peaks as number[], form.get("share") === "1");
    return number ? reply({ number }) : reply({ error: "invalid" }, 400);
  } catch (error) {
    console.error("voicemail: could not save", error);
    return reply({ error: "failed" }, 500);
  }
}
