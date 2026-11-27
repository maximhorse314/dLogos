import * as React from "react";
import { Check } from "./components/Check";
import { Check2 } from "./components/Check2";
import { DoubleRightArrow } from "./components/DoubleRightArrow";
import { Plus } from "./components/Plus";
import { Live } from "./components/Live";
import { Star } from "./components/Star";
import { StarFilled } from "./components/StarFilled";
import { Featured } from "./components/Featured";
import { View } from "./components/View";
import { Comment } from "./components/Comment";
import { Share } from "./components/Share";
import { Award } from "./components/Award";
import { Badge } from "./components/Badge";
import { Trending } from "./components/Trending";
import { EarOff } from "./components/EarOff";
import { Plant } from "./components/Plant";
import { Lightning } from "./components/Lightning";
import { Crown } from "./components/Crown";
import { UsersVote } from "./components/UsersVote";
import { Dialogue } from "./components/Dialogue";
import { Growth } from "./components/Growth";
import { Discord } from "./components/Discord";
import { TikTok } from "./components/TikTok";
import { Reddit } from "./components/Reddit";
import { X } from "./components/X";
import { Telegram } from "./components/Telegram";
import { WhatsApp } from "./components/WhatsApp";
import { Messenger } from "./components/Messenger";
import { Facebook } from "./components/Facebook";
import { LinkedIn } from "./components/LinkedIn";
import { Heart } from "./components/Heart";
import { Instagram } from "./components/Instagram";
import { YouTube } from "./components/YouTube";
import { Spotify } from "./components/Spotify";
import { ApplePodcasts } from "./components/ApplePodcasts";
import { Threads } from "./components/Threads";
import { Search } from "./components/Search";
import { Close } from "./components/Close";
import { ArrowRight } from "./components/ArrowRight";
import { ArrowLeft } from "./components/ArrowLeft";
import { Download } from "./components/Download";
import { Photo } from "./components/Photo";
import { Undo } from "./components/Undo";

const iconComponents = {
  check: Check,
  check2: Check2,
  doubleRightArrow: DoubleRightArrow,
  plus: Plus,
  live: Live,
  star: Star,
  starFilled: StarFilled,
  featured: Featured,
  view: View,
  comment: Comment,
  share: Share,
  award: Award,
  badge: Badge,
  trending: Trending,
  earOff: EarOff,
  plant: Plant,
  lightning: Lightning,
  crown: Crown,
  usersVote: UsersVote,
  dialogue: Dialogue,
  growth: Growth,
  discord: Discord,
  tiktok: TikTok,
  reddit: Reddit,
  x: X,
  telegram: Telegram,
  whatsapp: WhatsApp,
  messenger: Messenger,
  facebook: Facebook,
  linkedin: LinkedIn,
  heart: Heart,
  instagram: Instagram,
  youtube: YouTube,
  spotify: Spotify,
  applePodcasts: ApplePodcasts,
  threads: Threads,
  search: Search,
  close: Close,
  arrowRight: ArrowRight,
  arrowLeft: ArrowLeft,
  download: Download,
  photo: Photo,
  undo: Undo,
} as const;

export type IconVariant = keyof typeof iconComponents;

export interface IconProps extends React.SVGProps<SVGSVGElement> {
  variant: string;
}

const Icon = React.forwardRef<SVGSVGElement, IconProps>(
  ({ variant, ...props }, ref) => {
    const IconComponent = iconComponents[variant as keyof typeof iconComponents] as React.ComponentType<React.SVGProps<SVGSVGElement>>;
    
    if (!IconComponent) {
      console.warn(`Icon "${variant}" not found`);
      return null;
    }

    return (
      <IconComponent
        ref={ref}
        {...props}
      />
    );
  }
);
Icon.displayName = "Icon";

export { Icon };
export default Icon;