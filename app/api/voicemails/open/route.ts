import { allow, findByNumber, isReady, listenUrl, reply } from "../../../lib/voicemails";

export async function POST(request: Request) {
  if (!isReady()) return reply({ error: "closed" }, 503);
  try {
    if (!(await allow(request, "number", 30, 15))) return reply({ error: "wait" }, 429);
    const { number } = await request.json().catch(() => ({}));
    const row = await findByNumber(number);
    if (!row) return reply({ error: "missing" }, 404);
    return reply({
      url: await listenUrl(row),
      seconds: Number(row.seconds),
      peaks: row.peaks,
      mayShare: row.may_share,
      published: Boolean(row.published_at),
    });
  } catch (error) {
    console.error("voicemail: could not open", error);
    return reply({ error: "failed" }, 500);
  }
}
