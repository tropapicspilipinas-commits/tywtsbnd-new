const links = [
  ["/", "Unspoken Words"],
  ["/letters-to-geloy", "Letters to Geloy"],
  ["/voicemails", "Voicemails"],
  ["/submit", "Submit"],
] as const;

export default function SiteNav({ current }: { current?: string }) {
  return (
    <>
      <nav className="mt-10 flex flex-wrap justify-center gap-x-8 gap-y-4 text-[11px] uppercase tracking-[0.3em]">
        {links.map(([href, label]) => (
          <a
            key={href}
            href={href}
            aria-current={href === current ? "page" : undefined}
            className={
              href === current
                ? "italic font-semibold opacity-100 no-underline"
                : "opacity-40 hover:opacity-100 transition"
            }
          >
            {label}
          </a>
        ))}
      </nav>
      {current !== "/support" && <p className="mt-7 text-center text-sm">
        <a href="/support" className="opacity-70 underline underline-offset-4 hover:opacity-100 transition">
          I need someone to talk to now
        </a>
      </p>}
    </>
  );
}
