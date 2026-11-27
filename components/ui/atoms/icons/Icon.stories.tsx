import type { Meta, StoryObj } from "@storybook/nextjs";
import { Icon } from "./Icon";

const meta: Meta<typeof Icon> = {
  title: "Atoms/Icon",
  component: Icon,
  args: {
    variant: "check",
  },
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component: "A comprehensive icon component library with 100+ SVG icons. Each icon is optimized with unique IDs to prevent conflicts when multiple instances are rendered. Supports custom sizing via className and includes variants for UI elements, social media, actions, and more.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: { type: "select" },
      options: ["check", "star", "arrow", "arrowRight", "menu", "close", "search", "user", "settings", "heart", "share", "x", "telegram", "whatsapp", "messenger", "facebook", "linkedin", "download", "photo", "undo"],
      description: "Icon variant to display (100+ available)",
    },
    className: {
      control: { type: "text" },
      description: "Additional CSS classes for custom sizing and styling",
    },
  },
};

export default meta;

type Story = StoryObj<typeof Icon>;

export const Default: Story = {
  args: { 
    variant: "check",
  },
};

export const Small: Story = {
  args: { 
    variant: "check",
    className: "w-4 h-4",
  },
};

export const Large: Story = {
  args: { 
    variant: "check",
    className: "w-8 h-8",
  },
};

export const Primary: Story = {
  args: { 
    variant: "check",
    className: "text-dld-violet",
  },
};

export const DoubleRightArrow: Story = {
  args: { 
    variant: "doubleRightArrow",
  },
};

export const DoubleRightArrowSmall: Story = {
  args: { 
    variant: "doubleRightArrow",
    className: "w-4 h-4",
  },
};

export const DoubleRightArrowLarge: Story = {
  args: { 
    variant: "doubleRightArrow",
    className: "w-8 h-8",
  },
};

export const DoubleRightArrowPrimary: Story = {
  args: { 
    variant: "doubleRightArrow",
    className: "text-dld-violet",
  },
};

export const Plus: Story = {
  args: { 
    variant: "plus",
  },
};

export const PlusSmall: Story = {
  args: { 
    variant: "plus",
    className: "w-4 h-4",
  },
};

export const PlusLarge: Story = {
  args: { 
    variant: "plus",
    className: "w-8 h-8",
  },
};

export const PlusPrimary: Story = {
  args: { 
    variant: "plus",
    className: "text-dld-violet",
  },
};

export const Live: Story = {
  args: { 
    variant: "live",
  },
};

export const LiveSmall: Story = {
  args: { 
    variant: "live",
    className: "w-4 h-4",
  },
};

export const LiveLarge: Story = {
  args: { 
    variant: "live",
    className: "w-8 h-8",
  },
};

export const LivePrimary: Story = {
  args: { 
    variant: "live",
    className: "text-dld-violet",
  },
};

export const Star: Story = {
  args: { 
    variant: "star",
  },
};

export const StarSmall: Story = {
  args: { 
    variant: "star",
    className: "w-4 h-4",
  },
};

export const StarLarge: Story = {
  args: { 
    variant: "star",
    className: "w-8 h-8",
  },
};

export const StarPrimary: Story = {
  args: { 
    variant: "star",
    className: "text-dld-violet",
  },
};

export const Featured: Story = {
  args: { 
    variant: "featured",
  },
};

export const FeaturedSmall: Story = {
  args: { 
    variant: "featured",
    className: "w-4 h-4",
  },
};

export const FeaturedLarge: Story = {
  args: { 
    variant: "featured",
    className: "w-8 h-8",
  },
};

export const FeaturedPrimary: Story = {
  args: { 
    variant: "featured",
    className: "text-dld-violet",
  },
};

export const View: Story = {
  args: { 
    variant: "view",
  },
};

export const ViewSmall: Story = {
  args: { 
    variant: "view",
    className: "w-4 h-4",
  },
};

export const ViewLarge: Story = {
  args: { 
    variant: "view",
    className: "w-8 h-8",
  },
};

export const ViewPrimary: Story = {
  args: { 
    variant: "view",
    className: "text-dld-violet",
  },
};

export const Comment: Story = {
  args: { 
    variant: "comment",
  },
};

export const CommentSmall: Story = {
  args: { 
    variant: "comment",
    className: "w-4 h-4",
  },
};

export const CommentLarge: Story = {
  args: { 
    variant: "comment",
    className: "w-8 h-8",
  },
};

export const CommentPrimary: Story = {
  args: { 
    variant: "comment",
    className: "text-dld-violet",
  },
};

export const Share: Story = {
  args: { 
    variant: "share",
  },
};

export const ShareSmall: Story = {
  args: { 
    variant: "share",
    className: "w-4 h-4",
  },
};

export const ShareLarge: Story = {
  args: { 
    variant: "share",
    className: "w-8 h-8",
  },
};

export const SharePrimary: Story = {
  args: { 
    variant: "share",
    className: "text-dld-violet",
  },
};

export const Award: Story = {
  args: { 
    variant: "award",
  },
};

export const AwardSmall: Story = {
  args: { 
    variant: "award",
    className: "w-4 h-4",
  },
};

export const AwardLarge: Story = {
  args: { 
    variant: "award",
    className: "w-8 h-8",
  },
};

export const AwardPrimary: Story = {
  args: { 
    variant: "award",
    className: "text-dld-violet",
  },
};

export const Check2: Story = {
  args: { 
    variant: "check2",
  },
};

export const Check2Small: Story = {
  args: { 
    variant: "check2",
    className: "w-4 h-4",
  },
};

export const Check2Large: Story = {
  args: { 
    variant: "check2",
    className: "w-8 h-8",
  },
};

export const Check2Primary: Story = {
  args: { 
    variant: "check2",
    className: "text-dld-violet",
  },
};

export const Trending: Story = {
  args: { 
    variant: "trending",
  },
};

export const TrendingSmall: Story = {
  args: { 
    variant: "trending",
    className: "w-4 h-4",
  },
};

export const TrendingLarge: Story = {
  args: { 
    variant: "trending",
    className: "w-8 h-8",
  },
};

export const TrendingPrimary: Story = {
  args: { 
    variant: "trending",
    className: "text-dld-violet",
  },
};

export const EarOff: Story = {
  args: { 
    variant: "earOff",
  },
};

export const EarOffSmall: Story = {
  args: { 
    variant: "earOff",
    className: "w-4 h-4",
  },
};

export const EarOffLarge: Story = {
  args: { 
    variant: "earOff",
    className: "w-8 h-8",
  },
};

export const EarOffPrimary: Story = {
  args: { 
    variant: "earOff",
    className: "text-dld-violet",
  },
};

export const Plant: Story = {
  args: { 
    variant: "plant",
  },
};

export const PlantSmall: Story = {
  args: { 
    variant: "plant",
    className: "w-4 h-4",
  },
};

export const PlantLarge: Story = {
  args: { 
    variant: "plant",
    className: "w-8 h-8",
  },
};

export const PlantPrimary: Story = {
  args: { 
    variant: "plant",
    className: "text-dld-violet",
  },
};

export const Lightning: Story = {
  args: { 
    variant: "lightning",
  },
};

export const LightningSmall: Story = {
  args: { 
    variant: "lightning",
    className: "w-4 h-4",
  },
};

export const LightningLarge: Story = {
  args: { 
    variant: "lightning",
    className: "w-8 h-8",
  },
};

export const LightningPrimary: Story = {
  args: { 
    variant: "lightning",
    className: "text-dld-violet",
  },
};

export const Crown: Story = {
  args: { 
    variant: "crown",
  },
};

export const CrownSmall: Story = {
  args: { 
    variant: "crown",
    className: "w-4 h-4",
  },
};

export const CrownLarge: Story = {
  args: { 
    variant: "crown",
    className: "w-8 h-8",
  },
};

export const CrownPrimary: Story = {
  args: { 
    variant: "crown",
    className: "text-dld-violet",
  },
};

export const UsersVote: Story = {
  args: { 
    variant: "usersVote",
  },
};

export const UsersVoteSmall: Story = {
  args: { 
    variant: "usersVote",
    className: "w-4 h-4",
  },
};

export const UsersVoteLarge: Story = {
  args: { 
    variant: "usersVote",
    className: "w-8 h-8",
  },
};

export const UsersVotePrimary: Story = {
  args: { 
    variant: "usersVote",
    className: "text-dld-violet",
  },
};

export const Dialogue: Story = {
  args: { 
    variant: "dialogue",
  },
};

export const DialogueSmall: Story = {
  args: { 
    variant: "dialogue",
    className: "w-4 h-4",
  },
};

export const DialogueLarge: Story = {
  args: { 
    variant: "dialogue",
    className: "w-8 h-8",
  },
};

export const DialoguePrimary: Story = {
  args: { 
    variant: "dialogue",
    className: "text-dld-violet",
  },
};

export const Growth: Story = {
  args: { 
    variant: "growth",
  },
};

export const GrowthSmall: Story = {
  args: { 
    variant: "growth",
    className: "w-4 h-4",
  },
};

export const GrowthLarge: Story = {
  args: { 
    variant: "growth",
    className: "w-8 h-8",
  },
};

export const GrowthPrimary: Story = {
  args: { 
    variant: "growth",
    className: "text-dld-violet",
  },
};

export const Discord: Story = {
  args: { 
    variant: "discord",
  },
};

export const DiscordSmall: Story = {
  args: { 
    variant: "discord",
    className: "w-4 h-4",
  },
};

export const DiscordLarge: Story = {
  args: { 
    variant: "discord",
    className: "w-8 h-8",
  },
};

export const Heart: Story = {
  args: { 
    variant: "heart",
  },
};

export const HeartSmall: Story = {
  args: { 
    variant: "heart",
    className: "w-4 h-4",
  },
};

export const HeartLarge: Story = {
  args: { 
    variant: "heart",
    className: "w-8 h-8",
  },
};

export const Instagram: Story = {
  args: { 
    variant: "instagram",
  },
};

export const InstagramSmall: Story = {
  args: { 
    variant: "instagram",
    className: "w-4 h-4",
  },
};

export const InstagramLarge: Story = {
  args: { 
    variant: "instagram",
    className: "w-8 h-8",
  },
};

export const YouTube: Story = {
  args: { 
    variant: "youtube",
  },
};

export const YouTubeSmall: Story = {
  args: { 
    variant: "youtube",
    className: "w-4 h-4",
  },
};

export const YouTubeLarge: Story = {
  args: { 
    variant: "youtube",
    className: "w-8 h-8",
  },
};

export const WhatsApp: Story = {
  args: { 
    variant: "whatsapp",
  },
};

export const WhatsAppSmall: Story = {
  args: { 
    variant: "whatsapp",
    className: "w-4 h-4",
  },
};

export const WhatsAppLarge: Story = {
  args: { 
    variant: "whatsapp",
    className: "w-8 h-8",
  },
};

export const Messenger: Story = {
  args: { 
    variant: "messenger",
  },
};

export const MessengerSmall: Story = {
  args: { 
    variant: "messenger",
    className: "w-4 h-4",
  },
};

export const MessengerLarge: Story = {
  args: { 
    variant: "messenger",
    className: "w-8 h-8",
  },
};

export const Facebook: Story = {
  args: { 
    variant: "facebook",
  },
};

export const FacebookSmall: Story = {
  args: { 
    variant: "facebook",
    className: "w-4 h-4",
  },
};

export const FacebookLarge: Story = {
  args: { 
    variant: "facebook",
    className: "w-8 h-8",
  },
};

export const LinkedIn: Story = {
  args: { 
    variant: "linkedin",
  },
};

export const LinkedInSmall: Story = {
  args: { 
    variant: "linkedin",
    className: "w-4 h-4",
  },
};

export const LinkedInLarge: Story = {
  args: { 
    variant: "linkedin",
    className: "w-8 h-8",
  },
};

export const WhatsAppPrimary: Story = {
  args: { 
    variant: "whatsapp",
    className: "text-dld-violet",
  },
};

export const MessengerPrimary: Story = {
  args: { 
    variant: "messenger",
    className: "text-dld-violet",
  },
};

export const FacebookPrimary: Story = {
  args: { 
    variant: "facebook",
    className: "text-dld-violet",
  },
};

export const LinkedInPrimary: Story = {
  args: { 
    variant: "linkedin",
    className: "text-dld-violet",
  },
};

export const DiscordPrimary: Story = {
  args: { 
    variant: "discord",
    className: "text-dld-violet",
  },
};

export const Close: Story = {
  args: { 
    variant: "close",
  },
};

export const CloseSmall: Story = {
  args: { 
    variant: "close",
    className: "w-4 h-4",
  },
};

export const CloseLarge: Story = {
  args: { 
    variant: "close",
    className: "w-8 h-8",
  },
};

export const ClosePrimary: Story = {
  args: { 
    variant: "close",
    className: "text-dld-violet",
  },
};

export const CloseWhite: Story = {
  args: { 
    variant: "close",
    className: "text-white",
  },
};

export const ArrowRight: Story = {
  args: { 
    variant: "arrowRight",
  },
};

export const ArrowRightSmall: Story = {
  args: { 
    variant: "arrowRight",
    className: "w-4 h-4",
  },
};

export const ArrowRightLarge: Story = {
  args: { 
    variant: "arrowRight",
    className: "w-8 h-8",
  },
};

export const ArrowRightExtraLarge: Story = {
  args: { 
    variant: "arrowRight",
    className: "w-12 h-12",
  },
};

export const Download: Story = {
  args: { 
    variant: "download",
  },
};

export const DownloadSmall: Story = {
  args: { 
    variant: "download",
    className: "w-4 h-4",
  },
};

export const DownloadLarge: Story = {
  args: { 
    variant: "download",
    className: "w-8 h-8",
  },
};

export const DownloadPrimary: Story = {
  args: { 
    variant: "download",
    className: "text-dld-violet",
  },
};

export const Photo: Story = {
  args: { 
    variant: "photo",
  },
};

export const PhotoSmall: Story = {
  args: { 
    variant: "photo",
    className: "w-4 h-4",
  },
};

export const PhotoLarge: Story = {
  args: { 
    variant: "photo",
    className: "w-8 h-8",
  },
};

export const PhotoPrimary: Story = {
  args: { 
    variant: "photo",
    className: "text-dld-violet",
  },
};

export const Undo: Story = {
  args: { 
    variant: "undo",
  },
};

export const UndoSmall: Story = {
  args: { 
    variant: "undo",
    className: "w-4 h-4",
  },
};

export const UndoLarge: Story = {
  args: { 
    variant: "undo",
    className: "w-8 h-8",
  },
};

export const UndoPrimary: Story = {
  args: { 
    variant: "undo",
    className: "text-dld-violet",
  },
};

export const AllVariants: Story = {
  render: () => (
    <div className="space-y-8">
      {/* Check Icon Sizes */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Check Icon - Sizes</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="check" className="w-4 h-4" />
          <Icon variant="check" className="w-6 h-6" />
          <Icon variant="check" className="w-8 h-8" />
          <Icon variant="check" className="w-12 h-12" />
        </div>
      </div>

      {/* DoubleRightArrow Icon Sizes */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">DoubleRightArrow Icon - Sizes</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="doubleRightArrow" className="w-4 h-4" />
          <Icon variant="doubleRightArrow" className="w-6 h-6" />
          <Icon variant="doubleRightArrow" className="w-8 h-8" />
          <Icon variant="doubleRightArrow" className="w-12 h-12" />
        </div>
      </div>

      {/* Plus Icon Sizes */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Plus Icon - Sizes</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="plus" className="w-4 h-4" />
          <Icon variant="plus" className="w-6 h-6" />
          <Icon variant="plus" className="w-8 h-8" />
          <Icon variant="plus" className="w-12 h-12" />
        </div>
      </div>

      {/* Live Icon Sizes */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Live Icon - Sizes</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="live" className="w-4 h-4" />
          <Icon variant="live" className="w-6 h-6" />
          <Icon variant="live" className="w-8 h-8" />
          <Icon variant="live" className="w-12 h-12" />
        </div>
      </div>

      {/* Star Icon Sizes */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Star Icon - Sizes</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="star" className="w-4 h-4" />
          <Icon variant="star" className="w-6 h-6" />
          <Icon variant="star" className="w-8 h-8" />
          <Icon variant="star" className="w-12 h-12" />
        </div>
      </div>

      {/* Featured Icon Sizes */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Featured Icon - Sizes</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="featured" className="w-4 h-4" />
          <Icon variant="featured" className="w-6 h-6" />
          <Icon variant="featured" className="w-8 h-8" />
          <Icon variant="featured" className="w-12 h-12" />
        </div>
      </div>

      {/* View Icon Sizes */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">View Icon - Sizes</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="view" className="w-4 h-4" />
          <Icon variant="view" className="w-6 h-6" />
          <Icon variant="view" className="w-8 h-8" />
          <Icon variant="view" className="w-12 h-12" />
        </div>
      </div>

      {/* Comment Icon Sizes */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Comment Icon - Sizes</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="comment" className="w-4 h-4" />
          <Icon variant="comment" className="w-6 h-6" />
          <Icon variant="comment" className="w-8 h-8" />
          <Icon variant="comment" className="w-12 h-12" />
        </div>
      </div>

      {/* Share Icon Sizes */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Share Icon - Sizes</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="share" className="w-4 h-4" />
          <Icon variant="share" className="w-6 h-6" />
          <Icon variant="share" className="w-8 h-8" />
          <Icon variant="share" className="w-12 h-12" />
        </div>
      </div>

      {/* Award Icon Sizes */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Award Icon - Sizes</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="award" className="w-4 h-4" />
          <Icon variant="award" className="w-6 h-6" />
          <Icon variant="award" className="w-8 h-8" />
          <Icon variant="award" className="w-12 h-12" />
        </div>
      </div>

      {/* Check2 Icon Sizes */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Check2 Icon - Sizes</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="check2" className="w-4 h-4" />
          <Icon variant="check2" className="w-6 h-6" />
          <Icon variant="check2" className="w-8 h-8" />
          <Icon variant="check2" className="w-12 h-12" />
        </div>
      </div>

      {/* Trending Icon Sizes */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Trending Icon - Sizes</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="trending" className="w-4 h-4" />
          <Icon variant="trending" className="w-6 h-6" />
          <Icon variant="trending" className="w-8 h-8" />
          <Icon variant="trending" className="w-12 h-12" />
        </div>
      </div>

      {/* EarOff Icon Sizes */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">EarOff Icon - Sizes</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="earOff" className="w-4 h-4" />
          <Icon variant="earOff" className="w-6 h-6" />
          <Icon variant="earOff" className="w-8 h-8" />
          <Icon variant="earOff" className="w-12 h-12" />
        </div>
      </div>

      {/* Plant Icon Sizes */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Plant Icon - Sizes</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="plant" className="w-4 h-4" />
          <Icon variant="plant" className="w-6 h-6" />
          <Icon variant="plant" className="w-8 h-8" />
          <Icon variant="plant" className="w-12 h-12" />
        </div>
      </div>

      {/* Lightning Icon Sizes */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Lightning Icon - Sizes</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="lightning" className="w-4 h-4" />
          <Icon variant="lightning" className="w-6 h-6" />
          <Icon variant="lightning" className="w-8 h-8" />
          <Icon variant="lightning" className="w-12 h-12" />
        </div>
      </div>

      {/* Crown Icon Sizes */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Crown Icon - Sizes</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="crown" className="w-4 h-4" />
          <Icon variant="crown" className="w-6 h-6" />
          <Icon variant="crown" className="w-8 h-8" />
          <Icon variant="crown" className="w-12 h-12" />
        </div>
      </div>

      {/* UsersVote Icon Sizes */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">UsersVote Icon - Sizes</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="usersVote" className="w-4 h-4" />
          <Icon variant="usersVote" className="w-6 h-6" />
          <Icon variant="usersVote" className="w-8 h-8" />
          <Icon variant="usersVote" className="w-12 h-12" />
        </div>
      </div>

      {/* Dialogue Icon Sizes */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Dialogue Icon - Sizes</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="dialogue" className="w-4 h-4" />
          <Icon variant="dialogue" className="w-6 h-6" />
          <Icon variant="dialogue" className="w-8 h-8" />
          <Icon variant="dialogue" className="w-12 h-12" />
        </div>
      </div>

      {/* Growth Icon Sizes */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Growth Icon - Sizes</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="growth" className="w-4 h-4" />
          <Icon variant="growth" className="w-6 h-6" />
          <Icon variant="growth" className="w-8 h-8" />
          <Icon variant="growth" className="w-12 h-12" />
        </div>
      </div>

      {/* Discord Icon Sizes */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Discord Icon - Sizes</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="discord" className="w-4 h-4" />
          <Icon variant="discord" className="w-6 h-6" />
          <Icon variant="discord" className="w-8 h-8" />
          <Icon variant="discord" className="w-12 h-12" />
        </div>
      </div>

      {/* Close Icon Sizes */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Close Icon - Sizes</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="close" className="w-4 h-4" />
          <Icon variant="close" className="w-6 h-6" />
          <Icon variant="close" className="w-8 h-8" />
          <Icon variant="close" className="w-12 h-12" />
        </div>
      </div>

      {/* Check Icon Variants */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Check Icon - Color Variants</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="check" />
          <Icon variant="check" className="text-dld-violet" />
          <Icon variant="check" className="text-dld-gold1" />
          <Icon variant="check" className="text-green-500" />
          <Icon variant="check" className="text-yellow-500" />
          <Icon variant="check" className="text-red-500" />
          <Icon variant="check" className="text-gray-500" />
        </div>
      </div>

      {/* DoubleRightArrow Icon Variants */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">DoubleRightArrow Icon - Color Variants</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="doubleRightArrow" />
          <Icon variant="doubleRightArrow" className="text-dld-violet" />
          <Icon variant="doubleRightArrow" className="text-dld-gold1" />
          <Icon variant="doubleRightArrow" className="text-green-500" />
          <Icon variant="doubleRightArrow" className="text-yellow-500" />
          <Icon variant="doubleRightArrow" className="text-red-500" />
          <Icon variant="doubleRightArrow" className="text-gray-500" />
        </div>
      </div>

      {/* Plus Icon Variants */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Plus Icon - Color Variants</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="plus" />
          <Icon variant="plus" className="text-dld-violet" />
          <Icon variant="plus" className="text-dld-gold1" />
          <Icon variant="plus" className="text-green-500" />
          <Icon variant="plus" className="text-yellow-500" />
          <Icon variant="plus" className="text-red-500" />
          <Icon variant="plus" className="text-gray-500" />
        </div>
      </div>

      {/* Live Icon Variants */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Live Icon - Color Variants</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="live" />
          <Icon variant="live" className="text-dld-violet" />
          <Icon variant="live" className="text-dld-gold1" />
          <Icon variant="live" className="text-green-500" />
          <Icon variant="live" className="text-yellow-500" />
          <Icon variant="live" className="text-red-500" />
          <Icon variant="live" className="text-gray-500" />
        </div>
      </div>

      {/* Star Icon Variants */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Star Icon - Color Variants</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="star" />
          <Icon variant="star" className="text-dld-violet" />
          <Icon variant="star" className="text-dld-gold1" />
          <Icon variant="star" className="text-green-500" />
          <Icon variant="star" className="text-yellow-500" />
          <Icon variant="star" className="text-red-500" />
          <Icon variant="star" className="text-gray-500" />
        </div>
      </div>

      {/* Featured Icon Variants */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Featured Icon - Color Variants</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="featured" />
          <Icon variant="featured" className="text-dld-violet" />
          <Icon variant="featured" className="text-dld-gold1" />
          <Icon variant="featured" className="text-green-500" />
          <Icon variant="featured" className="text-yellow-500" />
          <Icon variant="featured" className="text-red-500" />
          <Icon variant="featured" className="text-gray-500" />
        </div>
      </div>

      {/* View Icon Variants */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">View Icon - Color Variants</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="view" />
          <Icon variant="view" className="text-dld-violet" />
          <Icon variant="view" className="text-dld-gold1" />
          <Icon variant="view" className="text-green-500" />
          <Icon variant="view" className="text-yellow-500" />
          <Icon variant="view" className="text-red-500" />
          <Icon variant="view" className="text-gray-500" />
        </div>
      </div>

      {/* Comment Icon Variants */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Comment Icon - Color Variants</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="comment" />
          <Icon variant="comment" className="text-dld-violet" />
          <Icon variant="comment" className="text-dld-gold1" />
          <Icon variant="comment" className="text-green-500" />
          <Icon variant="comment" className="text-yellow-500" />
          <Icon variant="comment" className="text-red-500" />
          <Icon variant="comment" className="text-gray-500" />
        </div>
      </div>

      {/* Share Icon Variants */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Share Icon - Color Variants</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="share" />
          <Icon variant="share" className="text-dld-violet" />
          <Icon variant="share" className="text-dld-gold1" />
          <Icon variant="share" className="text-green-500" />
          <Icon variant="share" className="text-yellow-500" />
          <Icon variant="share" className="text-red-500" />
          <Icon variant="share" className="text-gray-500" />
        </div>
      </div>

      {/* Award Icon Variants */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Award Icon - Color Variants</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="award" />
          <Icon variant="award" className="text-dld-violet" />
          <Icon variant="award" className="text-dld-gold1" />
          <Icon variant="award" className="text-green-500" />
          <Icon variant="award" className="text-yellow-500" />
          <Icon variant="award" className="text-red-500" />
          <Icon variant="award" className="text-gray-500" />
        </div>
      </div>

      {/* Check2 Icon Variants */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Check2 Icon - Color Variants</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="check2" />
          <Icon variant="check2" className="text-dld-violet" />
          <Icon variant="check2" className="text-dld-gold1" />
          <Icon variant="check2" className="text-green-500" />
          <Icon variant="check2" className="text-yellow-500" />
          <Icon variant="check2" className="text-red-500" />
          <Icon variant="check2" className="text-gray-500" />
        </div>
      </div>

      {/* Trending Icon Variants */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Trending Icon - Color Variants</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="trending" />
          <Icon variant="trending" className="text-dld-violet" />
          <Icon variant="trending" className="text-dld-gold1" />
          <Icon variant="trending" className="text-green-500" />
          <Icon variant="trending" className="text-yellow-500" />
          <Icon variant="trending" className="text-red-500" />
          <Icon variant="trending" className="text-gray-500" />
        </div>
      </div>

      {/* EarOff Icon Variants */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">EarOff Icon - Color Variants</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="earOff" />
          <Icon variant="earOff" className="text-dld-violet" />
          <Icon variant="earOff" className="text-dld-gold1" />
          <Icon variant="earOff" className="text-green-500" />
          <Icon variant="earOff" className="text-yellow-500" />
          <Icon variant="earOff" className="text-red-500" />
          <Icon variant="earOff" className="text-gray-500" />
        </div>
      </div>

      {/* Plant Icon Variants */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Plant Icon - Color Variants</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="plant" />
          <Icon variant="plant" className="text-dld-violet" />
          <Icon variant="plant" className="text-dld-gold1" />
          <Icon variant="plant" className="text-green-500" />
          <Icon variant="plant" className="text-yellow-500" />
          <Icon variant="plant" className="text-red-500" />
          <Icon variant="plant" className="text-gray-500" />
        </div>
      </div>

      {/* Lightning Icon Variants */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Lightning Icon - Color Variants</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="lightning" />
          <Icon variant="lightning" className="text-dld-violet" />
          <Icon variant="lightning" className="text-dld-gold1" />
          <Icon variant="lightning" className="text-green-500" />
          <Icon variant="lightning" className="text-yellow-500" />
          <Icon variant="lightning" className="text-red-500" />
          <Icon variant="lightning" className="text-gray-500" />
        </div>
      </div>

      {/* Crown Icon Variants */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Crown Icon - Color Variants</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="crown" />
          <Icon variant="crown" className="text-dld-violet" />
          <Icon variant="crown" className="text-dld-gold1" />
          <Icon variant="crown" className="text-green-500" />
          <Icon variant="crown" className="text-yellow-500" />
          <Icon variant="crown" className="text-red-500" />
          <Icon variant="crown" className="text-gray-500" />
        </div>
      </div>

      {/* UsersVote Icon Variants */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">UsersVote Icon - Color Variants</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="usersVote" />
          <Icon variant="usersVote" className="text-dld-violet" />
          <Icon variant="usersVote" className="text-dld-gold1" />
          <Icon variant="usersVote" className="text-green-500" />
          <Icon variant="usersVote" className="text-yellow-500" />
          <Icon variant="usersVote" className="text-red-500" />
          <Icon variant="usersVote" className="text-gray-500" />
        </div>
      </div>

      {/* Dialogue Icon Variants */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Dialogue Icon - Color Variants</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="dialogue" />
          <Icon variant="dialogue" className="text-dld-violet" />
          <Icon variant="dialogue" className="text-dld-gold1" />
          <Icon variant="dialogue" className="text-green-500" />
          <Icon variant="dialogue" className="text-yellow-500" />
          <Icon variant="dialogue" className="text-red-500" />
          <Icon variant="dialogue" className="text-gray-500" />
        </div>
      </div>

      {/* Growth Icon Variants */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Growth Icon - Color Variants</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="growth" />
          <Icon variant="growth" className="text-dld-violet" />
          <Icon variant="growth" className="text-dld-gold1" />
          <Icon variant="growth" className="text-green-500" />
          <Icon variant="growth" className="text-yellow-500" />
          <Icon variant="growth" className="text-red-500" />
          <Icon variant="growth" className="text-gray-500" />
        </div>
      </div>

      {/* Discord Icon Variants */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Discord Icon - Color Variants</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="discord" />
          <Icon variant="discord" className="text-dld-violet" />
          <Icon variant="discord" className="text-dld-gold1" />
          <Icon variant="discord" className="text-green-500" />
          <Icon variant="discord" className="text-yellow-500" />
          <Icon variant="discord" className="text-red-500" />
          <Icon variant="discord" className="text-gray-500" />
        </div>
      </div>

      {/* Close Icon Variants */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Close Icon - Color Variants</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="close" />
          <Icon variant="close" className="text-dld-violet" />
          <Icon variant="close" className="text-dld-gold1" />
          <Icon variant="close" className="text-green-500" />
          <Icon variant="close" className="text-yellow-500" />
          <Icon variant="close" className="text-red-500" />
          <Icon variant="close" className="text-white" />
          <Icon variant="close" className="text-gray-500" />
        </div>
      </div>

      {/* Size and Variant Combinations */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Combinations</h3>
        <div className="flex gap-4 items-center">
          <Icon variant="check" className="w-4 h-4 text-dld-violet" />
          <Icon variant="check" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="check" className="w-8 h-8 text-green-500" />
          <Icon variant="check" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="doubleRightArrow" className="w-4 h-4 text-dld-violet" />
          <Icon variant="doubleRightArrow" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="doubleRightArrow" className="w-8 h-8 text-green-500" />
          <Icon variant="doubleRightArrow" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="plus" className="w-4 h-4 text-dld-violet" />
          <Icon variant="plus" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="plus" className="w-8 h-8 text-green-500" />
          <Icon variant="plus" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="live" className="w-4 h-4 text-dld-violet" />
          <Icon variant="live" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="live" className="w-8 h-8 text-green-500" />
          <Icon variant="live" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="star" className="w-4 h-4 text-dld-violet" />
          <Icon variant="star" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="star" className="w-8 h-8 text-green-500" />
          <Icon variant="star" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="featured" className="w-4 h-4 text-dld-violet" />
          <Icon variant="featured" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="featured" className="w-8 h-8 text-green-500" />
          <Icon variant="featured" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="view" className="w-4 h-4 text-dld-violet" />
          <Icon variant="view" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="view" className="w-8 h-8 text-green-500" />
          <Icon variant="view" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="comment" className="w-4 h-4 text-dld-violet" />
          <Icon variant="comment" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="comment" className="w-8 h-8 text-green-500" />
          <Icon variant="comment" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="share" className="w-4 h-4 text-dld-violet" />
          <Icon variant="share" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="share" className="w-8 h-8 text-green-500" />
          <Icon variant="share" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="award" className="w-4 h-4 text-dld-violet" />
          <Icon variant="award" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="award" className="w-8 h-8 text-green-500" />
          <Icon variant="award" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="check2" className="w-4 h-4 text-dld-violet" />
          <Icon variant="check2" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="check2" className="w-8 h-8 text-green-500" />
          <Icon variant="check2" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="trending" className="w-4 h-4 text-dld-violet" />
          <Icon variant="trending" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="trending" className="w-8 h-8 text-green-500" />
          <Icon variant="trending" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="earOff" className="w-4 h-4 text-dld-violet" />
          <Icon variant="earOff" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="earOff" className="w-8 h-8 text-green-500" />
          <Icon variant="earOff" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="plant" className="w-4 h-4 text-dld-violet" />
          <Icon variant="plant" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="plant" className="w-8 h-8 text-green-500" />
          <Icon variant="plant" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="lightning" className="w-4 h-4 text-dld-violet" />
          <Icon variant="lightning" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="lightning" className="w-8 h-8 text-green-500" />
          <Icon variant="lightning" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="crown" className="w-4 h-4 text-dld-violet" />
          <Icon variant="crown" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="crown" className="w-8 h-8 text-green-500" />
          <Icon variant="crown" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="usersVote" className="w-4 h-4 text-dld-violet" />
          <Icon variant="usersVote" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="usersVote" className="w-8 h-8 text-green-500" />
          <Icon variant="usersVote" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="dialogue" className="w-4 h-4 text-dld-violet" />
          <Icon variant="dialogue" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="dialogue" className="w-8 h-8 text-green-500" />
          <Icon variant="dialogue" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="growth" className="w-4 h-4 text-dld-violet" />
          <Icon variant="growth" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="growth" className="w-8 h-8 text-green-500" />
          <Icon variant="growth" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="discord" className="w-4 h-4 text-dld-violet" />
          <Icon variant="discord" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="discord" className="w-8 h-8 text-green-500" />
          <Icon variant="discord" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="close" className="w-4 h-4 text-dld-violet" />
          <Icon variant="close" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="close" className="w-8 h-8 text-green-500" />
          <Icon variant="close" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="arrowRight" className="w-4 h-4" />
          <Icon variant="arrowRight" className="w-6 h-6" />
          <Icon variant="arrowRight" className="w-8 h-8" />
          <Icon variant="arrowRight" className="w-12 h-12" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="download" className="w-4 h-4 text-dld-violet" />
          <Icon variant="download" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="download" className="w-8 h-8 text-green-500" />
          <Icon variant="download" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="photo" className="w-4 h-4 text-dld-violet" />
          <Icon variant="photo" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="photo" className="w-8 h-8 text-green-500" />
          <Icon variant="photo" className="w-12 h-12 text-red-500" />
        </div>
        <div className="flex gap-4 items-center">
          <Icon variant="undo" className="w-4 h-4 text-dld-violet" />
          <Icon variant="undo" className="w-6 h-6 text-dld-gold1" />
          <Icon variant="undo" className="w-8 h-8 text-green-500" />
          <Icon variant="undo" className="w-12 h-12 text-red-500" />
        </div>
      </div>
    </div>
  ),
};
