import SiteNav from "../components/SiteNav";
import type { PublicRecording } from "../lib/voicemails";
import Grain from "./Grain";
import Recorder from "./Recorder";
import Shared from "./Shared";
import s from "./voicemails.module.css";

export default function View({ ready, recordings }: { ready: boolean; recordings: PublicRecording[] }) {
  return (
    <main className={s.main}>
      <Grain />
      <header className="pt-16 pb-8 text-center px-6">
        <h1>
          <img
            src="/title.png"
            alt="things you wanted to say but never did"
            className="w-[420px] md:w-[620px] max-w-full object-contain mx-auto"
          />
          <span className={s.sub}>/ voicemails</span>
        </h1>
        <SiteNav current="/voicemails" />
      </header>
      <div className={s.page}>
        {ready ? <Recorder /> : <p className={s.say}>Voicemails are not open yet. Please return soon.</p>}
        {recordings.length > 0 && <Shared recordings={recordings} />}
      </div>
    </main>
  );
}
