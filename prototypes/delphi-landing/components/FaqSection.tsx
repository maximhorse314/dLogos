/**
 * Closing FAQ, below the blog and above the CTA band: the last objections a
 * reader has, answered before they are asked to act.
 *
 * An accordion rather than a wall of prose, because the value is in finding
 * your own question fast. The first item opens on load so the pattern is
 * legible without a click, and the control is a real <button> with
 * aria-expanded so it works from the keyboard and reads correctly to a
 * screen reader.
 */
import { useState } from "react";
import s from "@/app/(app)/(home)/_components/landing/landing.module.css";
import { useReveal } from "./hooks";
import { FAQ_ITEMS } from "./faqData";

export function FaqSection() {
  const [introRef, introIn] = useReveal<HTMLDivElement>();
  // Single-open: two long answers at once push the rest off screen, which is
  // the thing an accordion exists to prevent.
  const [openId, setOpenId] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);

  return (
    <section className={s.section} id="faq">
      <div className={s.container}>
        <div ref={introRef} className={`${s.sectionIntro} ${introIn ? s.sectionIntroIn : ""}`}>
          <h2 className={s.sectionHead}>Frequently Asked Questions</h2>
        </div>

        <div className={s.faqList}>
          {FAQ_ITEMS.map((item) => {
            const open = openId === item.id;
            return (
              <div key={item.id} className={`${s.faqItem} ${open ? s.faqItemOpen : ""}`}>
                <button
                  type="button"
                  className={s.faqQuestion}
                  aria-expanded={open}
                  aria-controls={`faq-panel-${item.id}`}
                  id={`faq-button-${item.id}`}
                  onClick={() => setOpenId(open ? null : item.id)}
                >
                  <span>{item.question}</span>
                  {/* Two bars, one of which collapses into the other: a plus
                      that becomes a minus without swapping glyphs or fonts. */}
                  <span className={s.faqGlyph} aria-hidden="true">
                    <span className={s.faqGlyphBar} />
                    <span className={`${s.faqGlyphBar} ${s.faqGlyphBarV}`} />
                  </span>
                </button>
                <div
                  className={s.faqPanel}
                  id={`faq-panel-${item.id}`}
                  role="region"
                  aria-labelledby={`faq-button-${item.id}`}
                  hidden={!open}
                >
                  {item.answer.map((para) => (
                    <p key={para} className={s.faqAnswer}>
                      {para}
                    </p>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
