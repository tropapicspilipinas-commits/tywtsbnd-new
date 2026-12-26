import { findById, isReady, listenUrl, reply } from "../../../lib/voicemails";

// Public listening. Only recordings that are shared and approved.
export async function POST(request: Request) {
  if (!isReady()) return reply({ error: "closed" }, 503);
  try {
    const { id } = await request.json().catch(() => ({}));
    const row = await findById(id);
    if (!row || !row.may_share || !row.published_at) return reply({ error: "missing" }, 404);
    return reply({ url: await listenUrl(row) });
  } catch (error) {
    console.error("voicemail: could not play", error);
    return reply({ error: "failed" }, 500);
  }
}
