import type { Metadata } from "next";
import { cookies } from "next/headers";
import { COOKIE, inboxReady, listInbox, sessionIsValid } from "../../lib/voicemails";
import Inbox from "./Inbox";
import Login from "./Login";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Voicemail inbox",
  robots: { index: false, follow: false },
};

export default async function InboxPage() {
  if (!inboxReady()) return <Login closed />;
  if (!sessionIsValid((await cookies()).get(COOKIE)?.value)) return <Login />;
  return <Inbox recordings={await listInbox()} />;
}
