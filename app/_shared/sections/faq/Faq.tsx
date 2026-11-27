import s from "./faq.module.css";
import { FAQ_ITEMS } from "@/lib/landing/faqData";

/**
 * The FAQ's accordion as native `<details>` sharing one `name`, so opening one closes the other
 * (the Pages `FaqSection`'s single-open rule) with no JavaScript. The first is open on load;
 * every answer is in the HTML, so a crawler reads all of them.
 */
export function Faq() {
  return (
    <div className={s.faqList}>
      {FAQ_ITEMS.map((item, i) => (
        <details key={item.id} name="faq" open={i === 0} className={s.faqItem}>
          <summary className={s.faqQuestion}>
            <span>{item.question}</span>
            <span className={s.faqGlyph} aria-hidden="true">
              <span className={s.faqGlyphBar} />
              <span className={`${s.faqGlyphBar} ${s.faqGlyphBarV}`} />
            </span>
          </summary>
          <div className={s.faqPanel}>
            {item.answer.map((para) => (
              <p key={para} className={s.faqAnswer}>
                {para}
              </p>
            ))}
          </div>
        </details>
      ))}
    </div>
  );
}
