import type { Meta, StoryObj } from "@storybook/nextjs";
import { FeaturesGrid } from "./FeaturesGrid";
import { CommunityGrowthCard } from "@/components/ui/organisms/cards/community-growth-card";
import { TrendingGuestCard } from "@/components/ui/organisms/cards/trending-guest-card";
import { SocialFeedCard } from "@/components/ui/organisms/cards/social-feed-card";
import { EngagementDiagram } from "@/components/ui/organisms/engagement-diagram";

const meta: Meta<typeof FeaturesGrid> = {
  title: "Organisms/FeaturesGrid",
  component: FeaturesGrid,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "A grid container for displaying feature cards in a 2x2 layout with optional title and subtitle.",
      },
    },
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="w-full max-w-7xl mx-auto p-8 bg-dld-black min-h-screen">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    title: "dLogos empowers your listeners to amplify your pod",
    subtitle: "Transform audience engagement into measurable growth",
    features: [
      <CommunityGrowthCard
        key="1"
        title="Build a Community, Not Just an Audience"
        description="When listeners have a voice in your show, they stick around longer, engage deeper, and tell everyone they know"
        metrics={[
          { value: 15475, label: "Shares", prefix: "+" },
          { value: 3000000, label: "Views", prefix: "+" },
        ]}
        avatars={[
          {
            src: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100",
            alt: "User 1",
          },
          {
            src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=100",
            alt: "User 2",
          },
          {
            src: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100",
            alt: "User 3",
          },
          {
            src: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100",
            alt: "User 4",
          },
          {
            src: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=100",
            alt: "User 5",
          },
        ]}
      />,
      <TrendingGuestCard
        key="2"
        title="Drive Attention Before You Hit Record"
        description="Fans drive buzz and hype around potential guests—reaching new listeners before the episode even exists"
        speakerCardProps={{
          variant: "live",
          title: "Pavel Durov",
          primaryImage: {
            src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200",
            alt: "Pavel Durov",
          },
          secondaryTitle: "Lex Fridman",
          secondaryImage: {
            src: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=200",
            alt: "Lex Fridman",
          },
          badge: { label: "TRENDING", icon: "trending" },
          metric: { value: 58371, label: "Votes" },
          speakerPodcastSideBySide: true,
          renderMetric: () => (
            <div className="flex flex-col gap-1">
              <span className="text-dld-white text-sm font-semibold">58,371</span>
              <span className="text-dld-white/60 text-xs uppercase">Votes</span>
              <span className="text-dld-white/80 text-xs">
                + 735 questions from fans
              </span>
            </div>
          ),
        }}
      />,
      <SocialFeedCard
        key="3"
        title="See Fan Feedback in One Place"
        description="Stop hunting across X, Discord, Reddit, etc. dLogos aggregates guest requests, questions and topic suggestions from everywhere your fans are talking"
        socialIcons={[
          { variant: "x" },
          { variant: "tiktok" },
          { variant: "discord" },
          { variant: "instagram" },
          { variant: "reddit" },
          { variant: "youtube" },
        ]}
        feedItems={[
          {
            id: "1",
            text: "AI Tech Innovations",
            count: 1342,
            createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
          },
          {
            id: "2",
            text: "Mental Health in Startups",
            count: 498,
            createdAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
          },
          {
            id: "3",
            text: "Future of Remote Work",
            count: 185,
            createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(),
          },
        ]}
      />,
      <EngagementDiagram
        key="4"
        title="Prove Your Audience is Engaged"
        description="Show sponsors and guests what download numbers can't capture—thousands of votes, hundreds of questions, and verified community interest"
        speakerName="Slavoj Žižek"
        speakerImage={{
          src: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200",
          alt: "Slavoj Žižek",
        }}
        metrics={[
          { icon: "comment", value: 1443, position: "top" },
          { icon: "share", value: 1786, position: "bottom-left" },
          { icon: "heart", value: 1545, position: "bottom-right" },
        ]}
        attendees={[
          {
            id: "1",
            avatarUrl: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=100",
          },
          {
            id: "2",
            avatarUrl: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100",
          },
          {
            id: "3",
            avatarUrl: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=100",
          },
          {
            id: "4",
            avatarUrl: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=100",
          },
        ]}
      />,
    ],
  },
};

