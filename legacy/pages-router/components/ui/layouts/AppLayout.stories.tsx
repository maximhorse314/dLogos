import type { Meta, StoryObj } from "@storybook/nextjs";
import { AppLayout } from "./AppLayout";
import { ThemeProvider } from "next-themes";
import { SWRConfig } from "swr";

// Mock PostHog for Storybook
const MockPostHogProvider = ({ children }: { children: React.ReactNode }) => {
  return <>{children}</>;
};

const meta: Meta<typeof AppLayout> = {
  title: "Layouts/AppLayout",
  component: AppLayout,
  parameters: {
    layout: "fullscreen",
  },
  decorators: [
    (Story) => (
      <MockPostHogProvider>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <SWRConfig value={{ fetcher: () => Promise.resolve(null) }}>
            <Story />
          </SWRConfig>
        </ThemeProvider>
      </MockPostHogProvider>
    ),
  ],
};

export default meta;

type Story = StoryObj<typeof AppLayout>;

export const Default: Story = {
  args: {
    children: (
      <div className="container mx-auto px-4 py-16">
        <div className="text-center">
          <h1 className="text-4xl font-author font-medium text-foreground mb-6">
            Welcome to dLogos
          </h1>
          <p className="text-muted-foreground mb-8">
            This is the standard app layout with navbar, main content area, and footer.
          </p>
          <div className="grid md:grid-cols-2 gap-8">
            <div className="bg-card rounded-lg p-6 border">
              <h3 className="text-xl font-author font-medium text-card-foreground mb-4">
                Feature 1
              </h3>
              <p className="text-muted-foreground">
                This is a sample content block to demonstrate how the layout works with actual content.
              </p>
            </div>
            <div className="bg-card rounded-lg p-6 border">
              <h3 className="text-xl font-author font-medium text-card-foreground mb-4">
                Feature 2
              </h3>
              <p className="text-muted-foreground">
                The layout automatically handles the spacing and positioning of all elements.
              </p>
            </div>
          </div>
        </div>
      </div>
    ),
  },
};

export const LandingPage: Story = {
  args: {
    children: (
      <div className="min-h-screen bg-gradient-to-br from-dld-violet to-dld-black">
        <div className="container mx-auto px-4 py-16">
          <div className="text-center">
            <h1 className="text-5xl font-author font-medium text-dld-white mb-6">
              Shape the dialogues that shape the future
            </h1>
            <p className="text-dld-white/80 mb-8 text-lg">
              Join the conversation that matters most. Connect with thought leaders, 
              share insights, and drive meaningful change through dialogue.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <button className="bg-dld-violet text-dld-white px-8 py-3 rounded-lg font-author font-medium hover:bg-dld-violet/90 transition-colors">
                Get Started
              </button>
              <button className="border border-dld-gold2 text-dld-white px-8 py-3 rounded-lg font-author font-medium hover:bg-dld-gold2/20 transition-colors">
                Learn More
              </button>
            </div>
          </div>
        </div>
      </div>
    ),
  },
};

export const WithContent: Story = {
  args: {
    children: (
      <div className="container mx-auto px-4 py-16">
        <div className="max-w-4xl mx-auto">
          <h1 className="text-3xl font-author font-medium text-foreground mb-8">
            App Layout Features
          </h1>
          
          <div className="grid md:grid-cols-3 gap-6 mb-12">
            <div className="bg-card rounded-lg p-6 border">
              <h3 className="text-lg font-author font-medium text-card-foreground mb-3">
                Navigation
              </h3>
              <p className="text-muted-foreground text-sm">
                Responsive navbar with user authentication and theme switching.
              </p>
            </div>
            <div className="bg-card rounded-lg p-6 border">
              <h3 className="text-lg font-author font-medium text-card-foreground mb-3">
                SEO Head
              </h3>
              <p className="text-muted-foreground text-sm">
                Automatic SEO meta tags and structured data for better search visibility.
              </p>
            </div>
            <div className="bg-card rounded-lg p-6 border">
              <h3 className="text-lg font-author font-medium text-card-foreground mb-3">
                Footer
              </h3>
              <p className="text-muted-foreground text-sm">
                Comprehensive footer with links, contact info, and legal pages.
              </p>
            </div>
          </div>

          <div className="bg-muted/50 rounded-lg p-8">
            <h2 className="text-2xl font-author font-medium text-foreground mb-4">
              Layout Components
            </h2>
            <ul className="space-y-2 text-muted-foreground">
              <li>• <strong>Navbar:</strong> Main navigation with user menu and theme toggle</li>
              <li>• <strong>Main Content:</strong> Flexible content area with proper spacing</li>
              <li>• <strong>Footer:</strong> Links, contact information, and legal pages</li>
              <li>• <strong>Banners:</strong> Testnet environment and auth banners when needed</li>
              <li>• <strong>SEO:</strong> Automatic meta tags and structured data</li>
            </ul>
          </div>
        </div>
      </div>
    ),
  },
};

export const MinimalContent: Story = {
  args: {
    children: (
      <div className="container mx-auto px-4 py-8">
        <div className="text-center">
          <h1 className="text-2xl font-author font-medium text-foreground mb-4">
            Simple Page
          </h1>
          <p className="text-muted-foreground">
            This demonstrates how the layout works with minimal content.
          </p>
        </div>
      </div>
    ),
  },
};
