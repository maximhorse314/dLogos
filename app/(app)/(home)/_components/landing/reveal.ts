import s from "./landing.module.css";

/**
 * The Pages landing's `useReveal` pairs, as markup: the element renders with
 * its hidden class and `data-reveal` names the class `LandingEffects` adds
 * when it scrolls near.
 */
export const intro = { className: s.sectionIntro, "data-reveal": s.sectionIntroIn };

export function reveal(className = "") {
  return { className: className ? `${className} ${s.reveal}` : s.reveal, "data-reveal": s.revealIn };
}
