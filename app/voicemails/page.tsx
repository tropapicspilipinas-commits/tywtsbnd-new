import type { Metadata } from "next";
import { isReady, listPublic, type PublicRecording } from "../lib/voicemails";
import View from "./View";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Things You Wanted To Say But Never Did / voicemails",
  description: "Leave an anonymous voicemail.",
};

export default async function VoicemailsPage() {
  const ready = isReady();
  let recordings: PublicRecording[] = [];
  if (ready) {
    try {
      recordings = await listPublic();
    } catch (error) {
      console.error("voicemail: could not list", error);
    }
  }
  return <View ready={ready} recordings={recordings} />;
}
