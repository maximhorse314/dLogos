import { Star } from "lucide-react";
import { NavStar } from "@/app/_shared/sections/sectionNav/SectionNav";
import type { ProfilePageModel } from "../../_lib/pageModel";
import { action } from "../primitives/delegated";

/**
 * The speaker favourite toggle — the hero's star beside the social links and
 * the nav's star (`KOLProfileView` wires both to `useKOLFavorite`). Both are one
 * delegated action (`speaker-favorite`); signed out it opens the sign-in dialog.
 */
function starAttrs(model: ProfilePageModel, favorited: boolean) {
  return action("speaker-favorite", {
    identifier: model.identifier,
    favorited: String(favorited),
  });
}

export function SpeakerStarButton({
  model,
  favorited,
  variant,
}: {
  model: ProfilePageModel;
  favorited: boolean;
  variant: "hero" | "nav";
}) {
  if (variant === "nav") {
    return <NavStar attrs={starAttrs(model, favorited)} favorited={favorited} label="Favorite speaker" unlabel="Unfavorite speaker" />;
  }
  return (
    <button
      type="button"
      {...starAttrs(model, favorited)}
      className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors disabled:opacity-50 data-[pending=true]:opacity-50 ${
        favorited
          ? "border-dld-gold2/40 bg-dld-gold2/10 text-dld-goldInk"
          : "border-gray-200 bg-gray-100 text-gray-500 hover:text-gray-900 dark:border-dld-white/10 dark:bg-dld-white/[0.05] dark:text-gray-400 dark:hover:bg-dld-white/10 dark:hover:text-white"
      }`}
      title={favorited ? "Unfavorite speaker" : "Favorite speaker"}
    >
      <Star className="h-4 w-4" fill={favorited ? "currentColor" : "none"} />
    </button>
  );
}
