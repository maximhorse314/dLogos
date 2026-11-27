// The fixtures' storage host is OUR project's (utils/imageProxy trusts only that host, read from
// this env var at call time — another project's *.supabase.co bucket is proxied).
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.supabase.co";

const setOrganizationImage = jest.fn().mockResolvedValue({});

const ORGANIZATIONS = [
  {
    id: "org-with-logo",
    name: "Against Malaria Foundation",
    website_url: "https://www.againstmalaria.com",
    display_description: "Nets.",
    is_active: true,
    is_501c3_verified: true,
    total_raised_cents: 0,
    total_backers_count: 0,
    image_url: "https://project.supabase.co/storage/v1/object/public/org-logos/org-with-logo/1-mark.png",
  },
  {
    id: "org-without-logo",
    name: "Center for Humane Technology",
    website_url: "https://www.humanetech.com",
    display_description: "Realigning technology with humanity.",
    is_active: true,
    is_501c3_verified: true,
    total_raised_cents: 0,
    total_backers_count: 0,
    image_url: null,
  },
];

jest.mock("@/hooks/usePledges", () => ({
  usePledgeAdminQueue: () => ({
    queue: [],
    error: null,
    isLoading: false,
    confirmEpisode: jest.fn(),
    closePledging: jest.fn(),
    chargeQueue: jest.fn(),
    refundPledge: jest.fn(),
  }),
  useVerifiedOrganizations: () => ({
    organizations: ORGANIZATIONS,
    updateOrganization: jest.fn(),
    setOrganizationImage,
    importFromEveryOrg: jest.fn(),
  }),
  useAdminOrganizationSuggestions: () => ({ suggestions: [], reviewSuggestion: jest.fn() }),
  useAdminPledges: () => ({ pledges: [], error: null, isLoading: false }),
  useAdminDisbursementsQueue: () => ({
    queues: { send_now: [], send_later: [] },
    markSendNowDisbursed: jest.fn(),
    markSendLaterDisbursed: jest.fn(),
  }),
  useAdminEveryOrgSearch: () => ({ results: [], isLoading: false }),
  useAdminBeneficiaries: () => ({
    assignments: [],
    freezeOverrideActive: false,
    environment: "testnet",
    freezeActive: null,
    error: null,
    isLoading: false,
    assign: jest.fn(),
    mutate: jest.fn(),
  }),
  useAdminPledgeSettings: () => ({
    settings: {
      environment: "testnet",
      beneficiary_freeze_override: false,
      beneficiary_freeze_override_available: true,
    },
    isLoading: false,
    error: null,
    setBeneficiaryFreezeOverride: jest.fn(),
  }),
}));

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PledgesAdminSection } from "@/legacy/to-port/components/admin/PledgesAdminSection";
import { OrganizationImageEditor } from "@/components/admin/pledges/OrganizationImageEditor";
import type { VerifiedOrganization } from "@/interfaces/pledge";

/**
 * Types a URL key by key. Each partial URL ("h", "ht", ...) previews through the shared image
 * resolver, which warns that it is not a URL yet and falls back; pinned here rather than printed.
 */
async function typeUrl(user: ReturnType<typeof userEvent.setup>, field: HTMLElement, url: string) {
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  try {
    await user.type(field, url);
    expect(warn).toHaveBeenCalledWith("Invalid image URL:", "h");
  } finally {
    warn.mockRestore();
  }
}

async function openOrganizationsPane() {
  const user = userEvent.setup();
  render(<PledgesAdminSection />);
  await user.click(screen.getByRole("tab", { name: "Organizations" }));
  return user;
}

describe("Organizations pane logo affordance", () => {
  beforeEach(() => {
    setOrganizationImage.mockClear();
  });

  it("shows the stored logo on rows that have one and initials on rows that do not", async () => {
    await openOrganizationsPane();

    // Our own Supabase storage URL is a trusted passthrough, so the row renders it
    // verbatim rather than through /api/v2/image-proxy. That is the same decision the fan-facing
    // beneficiary card makes, which is why the admin thumbnail is evidence and not decoration.
    const logo = await screen.findByAltText("Against Malaria Foundation logo");
    expect(logo).toHaveAttribute(
      "src",
      "https://project.supabase.co/storage/v1/object/public/org-logos/org-with-logo/1-mark.png"
    );

    expect(screen.queryByAltText("Center for Humane Technology logo")).not.toBeInTheDocument();
    // `organizationInitials` takes the first two WORDS, so "Center for ..." is CF.
    expect(screen.getByText("CF")).toBeInTheDocument();
  });

  it("offers Set image where there is no logo and Replace image where there is one", async () => {
    await openOrganizationsPane();

    expect(await screen.findByRole("button", { name: /Set image/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Replace image/ })).toBeInTheDocument();
  });

  it("saves a pasted URL through the pane's own mutation", async () => {
    const user = await openOrganizationsPane();

    await user.click(await screen.findByRole("button", { name: /Set image/ }));
    await typeUrl(user, screen.getByLabelText("Image URL for Center for Humane Technology"), "https://cdn.example.com/cht.png");
    await user.click(screen.getByRole("button", { name: "Save image" }));

    expect(setOrganizationImage).toHaveBeenCalledWith(
      "org-without-logo",
      { image_url: "https://cdn.example.com/cht.png" },
      "logo"
    );
  });
});

describe("OrganizationImageEditor", () => {
  const organization = ORGANIZATIONS[1] as unknown as VerifiedOrganization;

  it("previews a pasted URL through the same resolver the beneficiary card uses", async () => {
    const user = userEvent.setup();
    render(<OrganizationImageEditor organization={organization} onSave={jest.fn()} />);

    await user.click(screen.getByRole("button", { name: /Set image/ }));
    await typeUrl(user, screen.getByLabelText("Image URL for Center for Humane Technology"), "https://cdn.example.com/cht.png");

    // Not a trusted CDN, so the preview is the proxied form — exactly what the public card
    // would request for this URL.
    expect(screen.getByAltText("Center for Humane Technology logo preview")).toHaveAttribute(
      "src",
      `/api/v2/image-proxy?url=${encodeURIComponent("https://cdn.example.com/cht.png")}`
    );
  });

  it("refuses to save with neither a file nor a URL", async () => {
    const onSave = jest.fn();
    const user = userEvent.setup();
    render(<OrganizationImageEditor organization={organization} onSave={onSave} />);

    await user.click(screen.getByRole("button", { name: /Set image/ }));
    await user.click(screen.getByRole("button", { name: "Save image" }));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText("Choose a file or paste an image URL.")).toBeInTheDocument();
  });

  it("rejects an oversized file in the browser rather than spending the round trip", async () => {
    const onSave = jest.fn();
    const user = userEvent.setup();
    render(<OrganizationImageEditor organization={organization} onSave={onSave} />);

    await user.click(screen.getByRole("button", { name: /Set image/ }));

    const oversized = new File([new Uint8Array(2 * 1024 * 1024 + 1)], "huge.png", { type: "image/png" });
    await user.upload(screen.getByLabelText(/Upload a logo/), oversized);

    expect(await screen.findByText(/Logos must be under 2MB/)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("sends a chosen file as base64 with its declared content type", async () => {
    const onSave = jest.fn().mockResolvedValue({});
    const user = userEvent.setup();
    render(<OrganizationImageEditor organization={organization} onSave={onSave} />);

    await user.click(screen.getByRole("button", { name: /Set image/ }));
    await user.upload(
      screen.getByLabelText(/Upload a logo/),
      new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "cht.png", { type: "image/png" })
    );

    expect(await screen.findByText("Uploading cht.png")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save image" }));

    expect(onSave).toHaveBeenCalledWith(
      "org-without-logo",
      { filename: "cht.png", data: expect.any(String), content_type: "image/png" },
      "logo"
    );
    // Base64 of the PNG signature, with the data: prefix stripped.
    expect(onSave.mock.calls[0][1].data).toBe(Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString("base64"));
  });
});

/**
 * THE SECOND SLOT. The card has two pictures and this panel edits both, so the tests that matter
 * are the ones proving the panel cannot send a backdrop to the logo column or hand the route a
 * file that slot will refuse.
 */
describe("OrganizationImageEditor backdrop slot", () => {
  const organization = ORGANIZATIONS[1] as unknown as VerifiedOrganization;

  async function openBackdrop() {
    const user = userEvent.setup();
    const onSave = jest.fn().mockResolvedValue({});
    render(<OrganizationImageEditor organization={organization} onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: /Set image/ }));
    await user.click(screen.getByRole("button", { name: /Backdrop/ }));
    return { user, onSave };
  }

  it("offers both wells, with the logo selected until an admin says otherwise", async () => {
    const user = userEvent.setup();
    render(<OrganizationImageEditor organization={organization} onSave={jest.fn()} />);

    await user.click(screen.getByRole("button", { name: /Set image/ }));

    expect(screen.getByRole("button", { name: /Logo/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Backdrop/ })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByLabelText(/Upload a logo/)).toBeInTheDocument();
  });

  it("switches the accepted types and the ceiling with the slot", async () => {
    await openBackdrop();

    expect(screen.getByRole("button", { name: /Backdrop/ })).toHaveAttribute("aria-pressed", "true");
    const input = screen.getByLabelText(/Upload a backdrop/);
    // The route drops SVG for this slot; the file picker must not offer it either.
    expect(input.getAttribute("accept")).toBe("image/png,image/jpeg,image/webp");
    expect(screen.getByText(/under 6MB/)).toBeInTheDocument();
  });

  it("sends the backdrop slot with a pasted URL", async () => {
    const { user, onSave } = await openBackdrop();

    await typeUrl(user, screen.getByLabelText("Backdrop URL for Center for Humane Technology"), "https://cdn.example.com/well.jpg");
    await user.click(screen.getByRole("button", { name: "Save image" }));

    expect(onSave).toHaveBeenCalledWith(
      "org-without-logo",
      { image_url: "https://cdn.example.com/well.jpg" },
      "backdrop"
    );
  });

  /**
   * The picker's own `accept` is the first refusal — the file never reaches the handler, which is
   * exactly what a browser does with a type the input does not list. The handler's check behind it
   * is for a file that arrives some other way; the route's is the one that actually binds.
   */
  it("stages nothing when an SVG is offered to the backdrop", async () => {
    const { user, onSave } = await openBackdrop();

    await user.upload(
      screen.getByLabelText(/Upload a backdrop/),
      new File(["<svg></svg>"], "mark.svg", { type: "image/svg+xml" })
    );

    expect(screen.queryByText("Uploading mark.svg")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save image" }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText("Choose a file or paste an image URL.")).toBeInTheDocument();
  });

  it("accepts a photograph the logo slot would have refused", async () => {
    const { user, onSave } = await openBackdrop();

    // 3MB: over the logo's 2MB ceiling, well under the backdrop's 6MB.
    await user.upload(
      screen.getByLabelText(/Upload a backdrop/),
      new File([new Uint8Array(3 * 1024 * 1024)], "well.jpg", { type: "image/jpeg" })
    );

    expect(await screen.findByText("Uploading well.jpg")).toBeInTheDocument();
    expect(screen.queryByText(/must be under/)).not.toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  /**
   * A staged file belongs to the slot it was staged for: a 3MB photograph is a valid backdrop and
   * an invalid logo, so carrying it across would stage a file the other slot must refuse.
   */
  it("clears a staged file when the slot changes", async () => {
    const { user } = await openBackdrop();

    await user.upload(
      screen.getByLabelText(/Upload a backdrop/),
      new File([new Uint8Array(3 * 1024 * 1024)], "well.jpg", { type: "image/jpeg" })
    );
    expect(await screen.findByText("Uploading well.jpg")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Logo/ }));

    expect(screen.queryByText("Uploading well.jpg")).not.toBeInTheDocument();
  });
});

describe("OrganizationImageEditor backdrop presets", () => {
  const organization = ORGANIZATIONS[1] as unknown as VerifiedOrganization;
  const realFetch = global.fetch;

  beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      blob: async () => new Blob(["webp-bytes"], { type: "image/webp" }),
    }) as unknown as typeof fetch;
  });
  afterEach(() => {
    global.fetch = realFetch;
  });

  it("shows the presets on the backdrop slot only", async () => {
    const user = userEvent.setup();
    render(<OrganizationImageEditor organization={organization} onSave={jest.fn()} />);
    await user.click(screen.getByRole("button", { name: /Set image/ }));

    expect(screen.queryByRole("button", { name: "Use the Violet preset" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Backdrop/ }));
    expect(screen.getAllByRole("button", { name: /^Use the .+ preset$/ })).toHaveLength(15);
  });

  it("stages a preset like a chosen file and saves it through the upload path", async () => {
    const user = userEvent.setup();
    const onSave = jest.fn().mockResolvedValue({});
    render(<OrganizationImageEditor organization={organization} onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: /Set image/ }));
    await user.click(screen.getByRole("button", { name: /Backdrop/ }));

    await user.click(screen.getByRole("button", { name: "Use the Ocean preset" }));

    expect(global.fetch).toHaveBeenCalledWith("/images/cause-backdrops/ocean.webp");
    expect(await screen.findByText("Uploading ocean.webp")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Use the Ocean preset" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Save image" }));

    expect(onSave).toHaveBeenCalledWith(
      "org-without-logo",
      { filename: "ocean.webp", data: btoa("webp-bytes"), content_type: "image/webp" },
      "backdrop"
    );
  });

  it("says so when a preset cannot be loaded", async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false }) as unknown as typeof fetch;
    const user = userEvent.setup();
    render(<OrganizationImageEditor organization={organization} onSave={jest.fn()} />);
    await user.click(screen.getByRole("button", { name: /Set image/ }));
    await user.click(screen.getByRole("button", { name: /Backdrop/ }));

    await user.click(screen.getByRole("button", { name: "Use the Ocean preset" }));

    expect(await screen.findByText("That preset did not load. Try again.")).toBeInTheDocument();
  });
});

describe("PledgesAdminSection deep link", () => {
  it("opens on the sub-tab a link names", () => {
    render(<PledgesAdminSection initialTab="organizations" />);
    expect(screen.getByRole("tab", { name: "Organizations" })).toHaveAttribute("aria-selected", "true");
  });

  it("ignores an unknown sub-tab and opens on the first", () => {
    render(<PledgesAdminSection initialTab="nonsense" />);
    expect(screen.getByRole("tab", { name: "Episodes" })).toHaveAttribute("aria-selected", "true");
  });
});
