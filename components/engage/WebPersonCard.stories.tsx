import type { Meta, StoryObj } from "@storybook/nextjs";
import { WebPersonCard } from "./WebPersonCard";
import type { CachedWebPerson } from "@/services/webPeopleSearch/types";

const meta: Meta<typeof WebPersonCard> = {
  title: "Engage/WebPersonCard",
  component: WebPersonCard,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "A single 'From the web' search result. The whole card is a button that fires `onSelect` to create/pick the person; the platform pills are independent external links (they stop propagation). While `isCreating`, a spinner overlays the card and it is disabled.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    onSelect: { action: "selected" },
    isCreating: {
      control: { type: "boolean" },
      description: "Overlays a spinner and disables the card while a create is in flight",
    },
    showProfileLinks: {
      control: { type: "boolean" },
      description: "When false, pills render as static chips instead of external links",
    },
  },
};

export default meta;

type Story = StoryObj<typeof WebPersonCard>;

const withImage: CachedWebPerson = {
  person_key: "jane-doe-x",
  name: "Jane Doe",
  headline: "Founder & CEO at Acme — writing about AI and product",
  image_url:
    "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=200&h=200&fit=crop",
  profiles: [
    { platform: "x", url: "https://x.com/janedoe", handle: "janedoe" },
    { platform: "linkedin", url: "https://linkedin.com/in/janedoe" },
  ],
};

const noImage: CachedWebPerson = {
  person_key: "sam-rivera-none",
  name: "Sam Rivera",
  headline: "Independent researcher and essayist",
  profiles: [
    { platform: "website", url: "https://samrivera.dev" },
    { platform: "wikipedia", url: "https://en.wikipedia.org/wiki/Sam_Rivera" },
  ],
};

const manyPlatforms: CachedWebPerson = {
  person_key: "alex-chen-many",
  name: "Alex Chen",
  headline: "Engineer, creator, and open-source maintainer",
  image_url:
    "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=200&h=200&fit=crop",
  profiles: [
    { platform: "x", url: "https://x.com/alexchen", handle: "alexchen" },
    { platform: "github", url: "https://github.com/alexchen" },
    { platform: "youtube", url: "https://youtube.com/@alexchen" },
    { platform: "instagram", url: "https://instagram.com/alexchen" },
    { platform: "linkedin", url: "https://linkedin.com/in/alexchen" },
  ],
};

export const WithImage: Story = {
  args: {
    person: withImage,
    isCreating: false,
  },
};

export const InitialsFallback: Story = {
  args: {
    person: noImage,
    isCreating: false,
  },
};

export const ManyPlatforms: Story = {
  args: {
    person: manyPlatforms,
    isCreating: false,
  },
};

export const Creating: Story = {
  args: {
    person: withImage,
    isCreating: true,
  },
};
