import { cn } from "@/utils/utils";
import s from "./endgame.module.css";

/** The research agent's mark: a small gold orbit. It turns while the agent works. */
export function AgentGlyph({ working = false }: { working?: boolean }) {
  return (
    <svg className={cn(s.agentGlyph, working && s.agentGlyphWorking)} viewBox="0 0 32 32" aria-hidden focusable="false">
      <circle cx="16" cy="16" r="14.5" className={s.agentRing} />
      <ellipse cx="16" cy="16" rx="14.5" ry="6" className={s.agentOrbit} />
      <circle cx="16" cy="16" r="3.2" className={s.agentCore} />
      <circle cx="28.5" cy="16" r="1.8" className={s.agentMoon} />
    </svg>
  );
}
