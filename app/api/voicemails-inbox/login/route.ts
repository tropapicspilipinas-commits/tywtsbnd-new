import { cookies } from "next/headers";
import { allow, COOKIE, inboxReady, newSession, passwordMatches, reply } from "../../../lib/voicemails";

export async function POST(request: Request) {
  if (!inboxReady()) return reply({ error: "closed" }, 503);
  try {
    if (!(await allow(request, "login", 10, 15))) return reply({ error: "wait" }, 429);
    const { password } = await request.json().catch(() => ({}));
    if (!passwordMatches(password)) return reply({ error: "wrong" }, 401);
    const { value, maxAge } = newSession();
    (await cookies()).set(COOKIE, value, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge,
    });
    return reply({ ok: true });
  } catch (error) {
    console.error("voicemail inbox: could not sign in", error);
    return reply({ error: "failed" }, 500);
  }
}

export async function DELETE() {
  (await cookies()).delete(COOKIE);
  return reply({ ok: true });
}
