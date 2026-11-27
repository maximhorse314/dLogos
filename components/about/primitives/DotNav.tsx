import { useCallback } from "react";

const SECTIONS = [
  { id: "hero", label: "Top" },
  { id: "decentralizing", label: "Decentralizing the Logos" },
  { id: "why-dialogue", label: "Why dialogue" },
  { id: "stewarding", label: "Stewarding dialogos" },
  { id: "mission-vision", label: "Mission · Vision · Values" },
  { id: "what-we-build", label: "What we build" },
  { id: "zeitgeist-dj", label: "Zeitgeist DJs" },
  { id: "closing", label: "The stakes" },
];

interface DotNavProps {
  activeSection: string;
}

export function DotNav({ activeSection }: DotNavProps) {
  const scrollTo = useCallback((id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  return (
    <nav className="fixed right-6 top-1/2 -translate-y-1/2 z-50 hidden lg:flex flex-col gap-3">
      {SECTIONS.map((s) => (
        <button
          key={s.id}
          onClick={() => scrollTo(s.id)}
          title={s.label}
          className="group relative flex items-center justify-end"
        >
          <span className="absolute right-5 px-2 py-1 rounded text-xs font-mono text-dld-white/70 bg-dld-darkGrey/90 border border-dld-violet/20 opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap pointer-events-none">
            {s.label}
          </span>
          <span
            className={`block w-2 h-2 rounded-full transition-all duration-300 ${
              activeSection === s.id
                ? "bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 scale-125 shadow-[0_0_8px_rgba(255,204,95,0.4)]"
                : "bg-dld-violet/30 hover:bg-dld-violet/60"
            }`}
          />
        </button>
      ))}
    </nav>
  );
}

export { SECTIONS };
