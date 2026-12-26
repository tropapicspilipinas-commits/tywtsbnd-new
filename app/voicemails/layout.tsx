import { typewriter } from "./font";

export default function VoicemailsLayout({ children }: { children: React.ReactNode }) {
  return <div className={typewriter.className}>{children}</div>;
}
