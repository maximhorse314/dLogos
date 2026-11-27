import s from "./endgame.module.css";

/** A section's two-tone head; its id labels the section. Rendered outside Suspense, so it never waits. */
export function SectionHead({ id, title, muted }: { id: string; title: string; muted: string }) {
  return (
    <div className={s.sectionHead}>
      <h2 id={`${id}-title`} className={s.h2}>
        {title} <span className={s.h2Muted}>{muted}</span>
      </h2>
    </div>
  );
}
