import type { Meta, StoryObj } from "@storybook/nextjs";
import { PodcasterCard } from "./PodcasterCard";
import { mockPodcasters } from "@/data/mockPodcasters";

const meta: Meta<typeof PodcasterCard> = {
  title: "Organisms/Cards/PodcasterCard",
  component: PodcasterCard,
  parameters: {
    layout: "centered",
    backgrounds: {
      default: "dark",
    },
    docs: {
      description: {
        component: "A card component for displaying podcast/podcaster information. Shows podcast cover art, title, and customizable metrics like nominee counts, vote counts, or other statistics. Supports flexible metric display with icons and custom formatters. Available in three variants: 'basic' (with title and caption, hover effect), 'standard' (210x210, with title) and 'simple' (96x96, no title).",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: "select",
      options: ["basic", "standard", "simple"],
      description: "Card variant - basic (with title and caption, hover effect), standard (210x210 with title) or simple (96x96 without title)",
    },
  },
};

export default meta;

type Story = StoryObj<typeof PodcasterCard>;

export const Default: Story = {
  args: {
    title: mockPodcasters[0].title,
    image: {
      src: mockPodcasters[0].imageUrl,
      alt: mockPodcasters[0].imageAlt || mockPodcasters[0].title,
    },
    metric: {
      value: mockPodcasters[0].nomineesCount,
      label: "NOMINEES",
      icon: "star",
    },
  },
};

export const HighNominees: Story = {
  args: {
    title: mockPodcasters[2].title,
    image: {
      src: mockPodcasters[2].imageUrl,
      alt: mockPodcasters[2].imageAlt || mockPodcasters[2].title,
    },
    metric: {
      value: mockPodcasters[2].nomineesCount,
      label: "NOMINEES",
      icon: "star",
    },
  },
};

export const MediumNominees: Story = {
  args: {
    title: mockPodcasters[1].title,
    image: {
      src: mockPodcasters[1].imageUrl,
      alt: mockPodcasters[1].imageAlt || mockPodcasters[1].title,
    },
    metric: {
      value: mockPodcasters[1].nomineesCount,
      label: "NOMINEES",
      icon: "star",
    },
  },
};

export const CustomMetric: Story = {
  args: {
    title: "All-In Podcast",
    image: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400",
      alt: "All-In Podcast",
    },
    metric: {
      value: 1250,
      label: "VOTES",
      icon: "check",
      formatter: (value) => value >= 1000 ? `${(value / 1000).toFixed(1)}K` : value.toString(),
    },
  },
};

export const WithoutMetric: Story = {
  args: {
    title: "Acquired",
    image: {
      src: "https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=400",
      alt: "Acquired Podcast",
    },
    displayMetric: false,
  },
};

export const CustomStyling: Story = {
  args: {
    title: mockPodcasters[3].title,
    image: {
      src: mockPodcasters[3].imageUrl,
      alt: mockPodcasters[3].imageAlt || mockPodcasters[3].title,
    },
    metric: {
      value: mockPodcasters[3].nomineesCount,
      label: "NOMINEES",
      icon: "star",
    },
    className: "p-4 bg-dld-darkGrey rounded-xl",
  },
};

export const AllPodcasters: Story = {
  render: () => (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-8 p-8">
      {mockPodcasters.map((podcaster) => (
        <PodcasterCard
          key={podcaster.id}
          title={podcaster.title}
          image={{
            src: podcaster.imageUrl,
            alt: podcaster.imageAlt || podcaster.title,
          }}
          metric={{
            value: podcaster.nomineesCount,
            label: "NOMINEES",
            icon: "star",
          }}
        />
      ))}
    </div>
  ),
};

// ============ Simple Variant Stories ============

export const SimpleVariant: Story = {
  args: {
    variant: "simple",
    title: mockPodcasters[0].title,
    image: {
      src: mockPodcasters[0].imageUrl,
      alt: mockPodcasters[0].imageAlt || mockPodcasters[0].title,
    },
    metric: {
      value: mockPodcasters[0].nomineesCount,
      label: "NOMINEES",
      icon: "star",
    },
  },
};

export const SimpleWithSecondaryMetric: Story = {
  args: {
    variant: "simple",
    title: mockPodcasters[1].title,
    image: {
      src: mockPodcasters[1].imageUrl,
      alt: mockPodcasters[1].imageAlt || mockPodcasters[1].title,
    },
    metric: {
      value: mockPodcasters[1].nomineesCount,
      label: "NOMINEES",
      icon: "star",
    },
    secondaryMetric: {
      value: 1250,
      label: "VOTES",
      icon: "check",
    },
  },
};

export const SimpleWithoutMetric: Story = {
  args: {
    variant: "simple",
    title: mockPodcasters[2].title,
    image: {
      src: mockPodcasters[2].imageUrl,
      alt: mockPodcasters[2].imageAlt || mockPodcasters[2].title,
    },
    displayMetric: false,
  },
};

export const BasicVariant: Story = {
  args: {
    variant: "basic",
    title: "The Diary Of A CEO",
    caption: "Business / Personal Development",
    image: {
      src: "https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=400",
      alt: "The Diary Of A CEO",
    },
  },
};

export const BasicVariantClickable: Story = {
  args: {
    variant: "basic",
    title: "The Joe Rogan Experience",
    caption: "Comedy",
    image: {
      src: "https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=400",
      alt: "The Joe Rogan Experience",
    },
    onClick: () => {
      console.log("Card clicked");
    },
  },
};

export const SimpleVariantComparison: Story = {
  render: () => (
    <div className="flex flex-col gap-12 p-8">
      <div>
        <h3 className="text-dld-white text-xl mb-4">Basic Variant (with hover effect)</h3>
        <div className="flex gap-8 flex-wrap">
          {mockPodcasters.slice(0, 3).map((podcaster) => (
            <PodcasterCard
              key={podcaster.id}
              variant="basic"
              title={podcaster.title}
              caption="Business / Technology"
              image={{
                src: podcaster.imageUrl,
                alt: podcaster.imageAlt || podcaster.title,
              }}
            />
          ))}
        </div>
      </div>
      <div>
        <h3 className="text-dld-white text-xl mb-4">Standard Variant (210x210)</h3>
        <div className="flex gap-8 flex-wrap">
          {mockPodcasters.slice(0, 3).map((podcaster) => (
            <PodcasterCard
              key={podcaster.id}
              variant="standard"
              title={podcaster.title}
              image={{
                src: podcaster.imageUrl,
                alt: podcaster.imageAlt || podcaster.title,
              }}
              metric={{
                value: podcaster.nomineesCount,
                label: "NOMINEES",
                icon: "star",
              }}
            />
          ))}
        </div>
      </div>
      <div>
        <h3 className="text-dld-white text-xl mb-4">Simple Variant (96x96)</h3>
        <div className="flex gap-8 flex-wrap">
          {mockPodcasters.slice(0, 3).map((podcaster) => (
            <PodcasterCard
              key={podcaster.id}
              variant="simple"
              title={podcaster.title}
              image={{
                src: podcaster.imageUrl,
                alt: podcaster.imageAlt || podcaster.title,
              }}
              metric={{
                value: podcaster.nomineesCount,
                label: "NOMINEES",
                icon: "star",
              }}
            />
          ))}
        </div>
      </div>
    </div>
  ),
};
