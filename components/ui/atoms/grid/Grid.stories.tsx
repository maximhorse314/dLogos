import type { Meta, StoryObj } from "@storybook/nextjs";
import { Grid } from "./Grid";

const meta: Meta<typeof Grid> = {
  title: "Atoms/Grid",
  component: Grid,
  args: {
    children: "Grid Content",
  },
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component: "A responsive grid layout component using Tailwind CSS grid system. Provides a 2-column mobile layout and 12-column desktop layout with configurable gaps. Supports full width or contained width (max-width 1440px, centered). Perfect for creating responsive page layouts and content grids.",
      },
    },
  },
  tags: ["autodocs"],
  argTypes: {
    width: {
      control: { type: "select" },
      options: ["full", "contained"],
      description: "Width variant: 'full' for full width, 'contained' for max-width 1440px centered",
    },
    className: {
      control: { type: "text" },
      description: "Additional CSS classes for custom styling",
    },
  },
};

export default meta;

type Story = StoryObj<typeof Grid>;

export const HalfWidth: Story = {
  args: { 
    children: (
      <>
        <div className="md:col-span-6 col-span-1 bg-dld-violet/20 p-4 rounded text-center">
          Half width (6 columns desktop, 1 column mobile)
        </div>
        <div className="md:col-span-6 col-span-1 bg-dld-gold1/20 p-4 rounded text-center">
          Half width (6 columns desktop, 1 column mobile)
        </div>
      </>
    )
  },
};

export const ThirdWidth: Story = {
  args: { 
    children: (
      <>
        <div className="md:col-span-4 col-span-1 bg-dld-violet/20 p-4 rounded text-center">
          Third (4 columns desktop, 1 column mobile)
        </div>
        <div className="md:col-span-4 col-span-1 bg-dld-gold1/20 p-4 rounded text-center">
          Third (4 columns desktop, 1 column mobile)
        </div>
        <div className="md:col-span-4 col-span-2 bg-dld-gold2/20 p-4 rounded text-center">
          Third (4 columns desktop, 2 columns mobile)
        </div>
      </>
    )
  },
};

export const FullWidth: Story = {
  args: {
    width: "full",
    children: (
      <div className="md:col-span-12 col-span-2 bg-dld-violet/20 p-4 rounded text-center">
        Full width grid (spans entire container width)
      </div>
    ),
  },
};

export const ContainedWidth: Story = {
  args: {
    width: "contained",
    children: (
      <div className="md:col-span-12 col-span-2 bg-dld-gold1/20 p-4 rounded text-center">
        Contained width grid (max-width 1440px, centered)
      </div>
    ),
  },
};

export const WidthComparison: Story = {
  render: () => (
    <div className="space-y-8">
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Full Width (default)</h3>
        <div className="text-sm text-dld-white/70 mb-4">
          Grid spans the entire container width
        </div>
        <div className="bg-dld-darkGrey/30 p-4 rounded">
          <Grid width="full">
            <div className="md:col-span-12 col-span-2 bg-dld-violet/20 p-4 rounded text-center">
              Full width grid content
            </div>
          </Grid>
        </div>
      </div>

      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Contained Width</h3>
        <div className="text-sm text-dld-white/70 mb-4">
          Grid has max-width 1440px and is centered with auto margins
        </div>
        <div className="bg-dld-darkGrey/30 p-4 rounded">
          <Grid width="contained">
            <div className="md:col-span-12 col-span-2 bg-dld-gold1/20 p-4 rounded text-center">
              Contained width grid (max-width 1440px)
            </div>
          </Grid>
        </div>
      </div>
    </div>
  ),
};

export const GridSystemDemo: Story = {
  render: () => (
    <div className="space-y-8">
      {/* Responsive Grid System */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Responsive Grid System</h3>
        <div className="text-sm text-dld-white/70 mb-4">
          Desktop: 12 columns, 40px margins, 20px gutters<br/>
          Mobile: 2 columns, 16px margins, 16px gutters
        </div>
        <Grid width="contained">
          <div className="md:col-span-12 col-span-2 bg-dld-violet/20 p-4 rounded text-center">
            Full width (12 columns desktop, 2 columns mobile)
          </div>
          <div className="md:col-span-6 col-span-1 bg-dld-gold1/20 p-4 rounded text-center">
            Half width (6 columns desktop, 1 column mobile)
          </div>
          <div className="md:col-span-6 col-span-1 bg-dld-gold2/20 p-4 rounded text-center">
            Half width (6 columns desktop, 1 column mobile)
          </div>
          <div className="md:col-span-4 col-span-1 bg-dld-violet/20 p-4 rounded text-center">
            Third (4 columns desktop, 1 column mobile)
          </div>
          <div className="md:col-span-4 col-span-1 bg-dld-gold1/20 p-4 rounded text-center">
            Third (4 columns desktop, 1 column mobile)
          </div>
          <div className="md:col-span-4 col-span-2 bg-dld-gold2/20 p-4 rounded text-center">
            Third (4 columns desktop, 2 columns mobile)
          </div>
        </Grid>
      </div>

      {/* Layout Examples */}
      <div className="space-y-4">
        <h3 className="text-dld-white text-lg font-medium">Common Layout Patterns</h3>
        <Grid width="contained">
          <div className="md:col-span-8 col-span-1 bg-dld-violet/20 p-4 rounded text-center">
            Main content (8 columns desktop, 1 column mobile)
          </div>
          <div className="md:col-span-4 col-span-1 bg-dld-gold1/20 p-4 rounded text-center">
            Sidebar (4 columns desktop, 1 column mobile)
          </div>
        </Grid>
      </div>
    </div>
  ),
};
