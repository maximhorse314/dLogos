import ex from "@/app/_shared/styles/explore.module.css";
import { Bone, TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import { FAVORITES_PROMPT } from "./copy";
import { MARK_FAN_BOX } from "./marks";
import s from "./favoritesPrompt.module.css";

/**
 * The favorites prompt's skeleton: the band's own classes around its words, invisible, so it has the
 * band's size at every width (a page whose skeleton fit knows the band will show draws it, the fan's
 * own profile).
 */
export function FavoritesPromptSkeleton() {
  return (
    <div className={ex.container} aria-hidden="true">
      <div className={s.prompt}>
        <Bone className={`${s.marks} rounded-full`} style={{ width: MARK_FAN_BOX.width, height: MARK_FAN_BOX.height }} />
        <div className={s.text}>
          <p className={s.eyebrow}>
            <TextBone text={FAVORITES_PROMPT.eyebrow} />
          </p>
          <p className={s.title}>
            <TextBone text={FAVORITES_PROMPT.title} />
          </p>
          <p className={s.line}>
            <TextBone text={FAVORITES_PROMPT.line} />
          </p>
        </div>
        <div className={s.actions}>
          <span className={`${ex.btn} relative`}>
            <Bone className="absolute inset-0 rounded-[12px]" />
            <span className="invisible">{FAVORITES_PROMPT.cta}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
