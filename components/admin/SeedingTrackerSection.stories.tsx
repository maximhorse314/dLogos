import type { Meta, StoryObj } from "@storybook/nextjs";
import { SWRConfig } from "swr";
import { SeedingTrackerSection } from "./SeedingTrackerSection";
import type { SeedingOverviewResponse } from "./seedingTracker/types";

const MOCK_POPULATED: SeedingOverviewResponse = {
  total: 3,
  rows: [
    {
      page_id: "00000000-0000-0000-0000-000000000001",
      page_type: "nomination",
      name: "Lex Fridman Podcast × Elon Musk",
      subtitle: "@elonmusk",
      image_url: "https://images.unsplash.com/photo-1511367461989-f85a21fda167?w=160",
      href: "/podcasts/lex-fridman/guests/elonmusk",
      section_flags: {
        why_this_matters: true,
        topics: true,
        comments: true,
        what_people_are_saying: true,
        updates: false,
        catalysts: false,
      },
      sections_seeded: 4,
      sections_total: 6,
      last_seeded_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      nominations_count: null,
    },
    {
      page_id: "00000000-0000-0000-0000-000000000002",
      page_type: "podcast",
      name: "Lex Fridman Podcast",
      subtitle: "lex-fridman",
      image_url: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=160",
      href: "/podcasts/lex-fridman",
      section_flags: {
        description: true,
        categories: true,
        hosts: true,
        social_links: true,
        similar_pods: true,
        featured_episode: true,
        latest_episode: true,
        clips: true,
        deep_dives: true,
      },
      sections_seeded: 9,
      sections_total: 9,
      last_seeded_at: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
      nominations_count: 42,
    },
    {
      page_id: "00000000-0000-0000-0000-000000000003",
      page_type: "speaker",
      name: "Elon Musk",
      subtitle: "@elonmusk",
      image_url: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=160",
      href: "/elonmusk",
      section_flags: { bio: true, embedded_media: false },
      sections_seeded: 1,
      sections_total: 2,
      last_seeded_at: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
      nominations_count: null,
    },
  ],
};

const MOCK_EMPTY: SeedingOverviewResponse = { total: 0, rows: [] };

const makeFetcher = (response: SeedingOverviewResponse | Error) => async () => {
  if (response instanceof Error) throw response;
  return response;
};

const meta: Meta<typeof SeedingTrackerSection> = {
  title: "Admin/SeedingTrackerSection",
  component: SeedingTrackerSection,
  parameters: { layout: "padded" },
  tags: ["autodocs"],
};

export default meta;

type Story = StoryObj<typeof SeedingTrackerSection>;

export const Populated: Story = {
  decorators: [
    (Story) => (
      <SWRConfig value={{ fetcher: makeFetcher(MOCK_POPULATED), provider: () => new Map() }}>
        <Story />
      </SWRConfig>
    ),
  ],
};

export const Empty: Story = {
  decorators: [
    (Story) => (
      <SWRConfig value={{ fetcher: makeFetcher(MOCK_EMPTY), provider: () => new Map() }}>
        <Story />
      </SWRConfig>
    ),
  ],
};

export const ErrorState: Story = {
  decorators: [
    (Story) => (
      <SWRConfig value={{ fetcher: makeFetcher(new Error("Request failed")), provider: () => new Map() }}>
        <Story />
      </SWRConfig>
    ),
  ],
};
