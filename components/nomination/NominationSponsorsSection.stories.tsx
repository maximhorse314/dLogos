import type { Meta, StoryObj } from "@storybook/nextjs";
import { NominationSponsorsSection } from "./NominationSponsorsSection";
import { NominationPresentedByStrip } from "./NominationPresentedByStrip";
import type { NominationSponsor } from "@/services/nominations";

const gold = (
  id: string,
  name: string,
  logo: string,
  tagline: string,
  comment: string,
  accent: string,
  sort: number
): NominationSponsor => ({
  id,
  name,
  logo_url: logo,
  link: "https://example.com",
  accent_color: accent,
  tagline,
  comment,
  metadata: { tier: "gold" },
  sort_order: sort,
});

const bronze = (id: string, name: string, logo: string, sort: number): NominationSponsor => ({
  id,
  name,
  logo_url: logo,
  link: "https://example.com",
  accent_color: null,
  tagline: null,
  comment: null,
  metadata: { tier: "bronze" },
  sort_order: sort,
});

// Mirrors the seeded JRE x @saylor layout: 2 Gold / 3 Silver / 6 Bronze.
const SAYLOR_SPONSORS: NominationSponsor[] = [
  gold("strike", "Strike", "/logos/sponsors/strike.png", "Buy, send, and receive Bitcoin instantly. Powered by Lightning.", "Presenting backer — funding $50k of the appearance pot.", "#0A0A0A", 0),
  gold("river", "River", "/logos/sponsors/river.png", "Bitcoin-only platform for buying, holding, and earning.", "Matching every fan pledge above $100.", "#1955FF", 1),
  {
    id: "swan",
    name: "Swan Bitcoin",
    logo_url: "/logos/sponsors/swan.png",
    link: "https://www.swanbitcoin.com",
    accent_color: "#ECC07A",
    tagline: "Automatic, recurring Bitcoin accumulation.",
    comment: "Covers Saylor's travel and post-show share-card distribution.",
    metadata: { tier: "silver" },
    sort_order: 0,
  },
  {
    id: "unchained",
    name: "Unchained",
    logo_url: "/logos/sponsors/unchained.png",
    link: "https://unchained.com",
    accent_color: "#F5C24A",
    tagline: "Bitcoin financial services — multisig vaults, IRAs, loans.",
    comment: "Backing $25k toward the show-day production budget.",
    metadata: { tier: "silver" },
    sort_order: 1,
  },
  {
    id: "casa",
    name: "Casa",
    logo_url: "/logos/sponsors/casa.png",
    link: "https://casa.io",
    accent_color: "#F2A765",
    tagline: "Multi-key self-custody for serious Bitcoiners.",
    comment: "Funding the pot, plus 1-year custody plans for the top 25 backers.",
    metadata: { tier: "silver" },
    sort_order: 2,
  },
  bronze("bitwise", "Bitwise", "/logos/sponsors/bitwise.png", 0),
  bronze("ledger", "Ledger", "/logos/sponsors/ledger.svg", 1),
  bronze("trezor", "Trezor", "/logos/sponsors/trezor.svg", 2),
  bronze("blockstream", "Blockstream", "/logos/sponsors/blockstream.svg", 3),
  bronze("foundation", "Foundation", "/logos/sponsors/foundation.svg", 4),
  bronze("voltage", "Voltage", "/logos/sponsors/voltage.svg", 5),
];

const meta: Meta<typeof NominationSponsorsSection> = {
  title: "Nomination/NominationSponsorsSection",
  component: NominationSponsorsSection,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "Tiered 'Campaign Made Possible By' section. Gold = prominent gold-ring cards, Silver = compact cards with descriptions, Bronze = logo-only carousel. In promo mode the same shells render as open 'YOUR BRAND' slots.",
      },
    },
  },
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof NominationSponsorsSection>;

export const AllTiers: Story = {
  args: { sponsors: SAYLOR_SPONSORS },
};

export const GoldOnly: Story = {
  args: { sponsors: SAYLOR_SPONSORS.filter((s) => s.metadata?.tier === "gold") },
};

export const Empty: Story = {
  args: { sponsors: [] },
};

/** The above-the-fold "Presented by" strip plus the full section beneath it. */
export const WithPresentedByStrip: StoryObj = {
  render: () => (
    <div className="space-y-10">
      <NominationPresentedByStrip sponsors={SAYLOR_SPONSORS} />
      <NominationSponsorsSection sponsors={SAYLOR_SPONSORS} />
    </div>
  ),
};

/** Promo/pitch view (?promo=1): open Gold slot strip + tiered placeholder slots. */
export const PromoMode: StoryObj = {
  render: () => (
    <div className="space-y-10">
      <NominationPresentedByStrip sponsors={[]} promo />
      <NominationSponsorsSection sponsors={[]} promo />
    </div>
  ),
};
