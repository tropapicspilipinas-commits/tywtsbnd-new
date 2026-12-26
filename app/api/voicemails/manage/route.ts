import { allow, erase, findByNumber, isReady, reply, update } from "../../../lib/voicemails";

// What a person can do to their own recording, using its number.
export async function POST(request: Request) {
  if (!isReady()) return reply({ error: "closed" }, 503);
  try {
    if (!(await allow(request, "number", 30, 15))) return reply({ error: "wait" }, 429);
    const { number, action } = await request.json().catch(() => ({}));
    const row = await findByNumber(number);
    if (!row) return reply({ error: "missing" }, 404);

    if (action === "delete") await erase(row);
    else if (action === "private") await update(row.id, { may_share: false, published_at: null });
    else if (action === "share") await update(row.id, { may_share: true });
    else return reply({ error: "invalid" }, 400);
    return reply({ ok: true });
  } catch (error) {
    console.error("voicemail: could not change", error);
    return reply({ error: "failed" }, 500);
  }
}
