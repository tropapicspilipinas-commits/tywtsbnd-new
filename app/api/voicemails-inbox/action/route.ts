import { cookies } from "next/headers";
import { COOKIE, erase, findById, listenUrl, publish, reply, sessionIsValid, update } from "../../../lib/voicemails";

// There is deliberately no action here that turns a private recording into a shared one.
export async function POST(request: Request) {
  if (!sessionIsValid((await cookies()).get(COOKIE)?.value)) return reply({ error: "signed-out" }, 401);
  try {
    const { id, action } = await request.json().catch(() => ({}));
    const row = await findById(id);
    if (!row) return reply({ error: "missing" }, 404);

    switch (action) {
      case "play":
        if (!row.heard_at) await update(row.id, { heard_at: new Date().toISOString() });
        return reply({ url: await listenUrl(row) });
      case "video":
        // Videos are made for posting, so a private recording never gets one.
        return row.may_share ? reply({ url: await listenUrl(row) }) : reply({ error: "private" }, 409);
      case "download": {
        const label = row.may_share ? "MAY-BE-SHARED" : "PRIVATE-DO-NOT-POST";
        const name = `${label}_${row.created_at.slice(0, 10)}_${row.id.slice(0, 8)}.${row.path.split(".").pop()}`;
        return reply({ url: await listenUrl(row, name) });
      }
      case "publish":
        return (await publish(row.id)) ? reply({ ok: true }) : reply({ error: "private" }, 409);
      case "unpublish":
        await update(row.id, { published_at: null });
        return reply({ ok: true });
      case "delete":
        await erase(row);
        return reply({ ok: true });
      default:
        return reply({ error: "invalid" }, 400);
    }
  } catch (error) {
    console.error("voicemail inbox: action failed", error);
    return reply({ error: "failed" }, 500);
  }
}
