import type { Meta, StoryObj } from "@storybook/nextjs";
import { LandingLayout } from "./LandingLayout";
import { ThemeProvider } from "next-themes";
import { SWRConfig } from "swr";

// Mock Hero component for stories
const MockHero = ({ className }: { className?: string }) => (
  <div className={`bg-gradient-to-b from-dld-purple to-dld-black py-24 ${className}`}>
    <div className="container mx-auto px-4 text-center">
      <h1 className="text-5xl font-author font-bold text-dld-white mb-6">
        Welcome to dLogos
      </h1>
      <p className="text-xl text-dld-white/80 max-w-2xl mx-auto">
        This is a mock hero section for demonstration purposes
      </p>
    </div>
  </div>
);

const meta: Meta<typeof LandingLayout> = {
  title: "Layouts/LandingLayout",
  component: LandingLayout,
  parameters: {
    layout: "fullscreen",
  },
  decorators: [
    (Story) => (
      <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
        <SWRConfig value={{ fetcher: () => Promise.resolve(null) }}>
          <Story />
        </SWRConfig>
      </ThemeProvider>
    ),
  ],
};

export default meta;

type Story = StoryObj<typeof LandingLayout>;

export const Default: Story = {
  args: {
    hero: MockHero,
    children: (
      <div className="container mx-auto px-4 py-16">
        <div className="text-center">
          <h2 className="text-3xl font-author font-medium text-dld-white mb-6">
            Main Content Area
          </h2>
          <p className="text-dld-white/80 mb-8">
            This is where your page content will be rendered. The layout includes:
          </p>
          <ul className="text-dld-white/60 text-left max-w-md mx-auto">
            <li>• Sticky Navbar at the top</li>
            <li>• Hero section with gradient background</li>
            <li>• Main content area (this section)</li>
            <li>• Footer at the bottom</li>
          </ul>
        </div>
      </div>
    ),
  },
};

export const WithContent: Story = {
  args: {
    hero: MockHero,
    children: (
      <div className="container mx-auto px-4 py-16">
        <div className="grid md:grid-cols-2 gap-8">
          <div className="bg-dld-dark-grey/50 rounded-lg p-6">
            <h3 className="text-xl font-author font-medium text-dld-white mb-4">
              Feature 1
            </h3>
            <p className="text-dld-white/80">
              This is a sample content block to demonstrate how the layout works with actual content.
            </p>
          </div>
          <div className="bg-dld-dark-grey/50 rounded-lg p-6">
            <h3 className="text-xl font-author font-medium text-dld-white mb-4">
              Feature 2
            </h3>
            <p className="text-dld-white/80">
              The layout automatically handles the spacing and positioning of all elements.
            </p>
          </div>
        </div>
      </div>
    ),
  },
};
