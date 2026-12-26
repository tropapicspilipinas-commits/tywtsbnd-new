import type { Metadata } from "next";
import SiteNav from "../components/SiteNav";

export const metadata: Metadata = { title: "I need someone to talk to now" };

export default function SupportPage() {
  return (
    <main className="min-h-screen bg-black text-white px-6 py-16">
      <div className="max-w-xl mx-auto space-y-6 text-lg leading-relaxed">
        <h1 className="text-3xl">I need someone to talk to now</h1>
        <p>
          Messages left on this site are not read or heard right away. If you might hurt yourself or you are in
          danger, please call your local emergency number.
        </p>
        <p>
          In the United States, you can call or text <a className="underline" href="tel:988">988</a> at any hour.
        </p>
        <p>
          In the Philippines, the NCMH Crisis Hotline answers at any hour. Call{" "}
          <a className="underline" href="tel:1553">1553</a> from a landline,{" "}
          <a className="underline" href="tel:+639178998727">0917-899-8727</a> from Globe or TM, or{" "}
          <a className="underline" href="tel:+639190571553">0919-057-1553</a> from Smart or TNT.
        </p>
        <p>
          Anywhere else,{" "}
          <a className="underline" href="https://findahelpline.com">findahelpline.com</a> lists free lines by country.
        </p>
      </div>
      <SiteNav current="/support" />
    </main>
  );
}
