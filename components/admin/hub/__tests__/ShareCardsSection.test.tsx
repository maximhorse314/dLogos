import React from "react";
import { screen, fireEvent, waitFor, act, within } from "@testing-library/react";
import { renderWithHub } from "./testUtils";
import { ShareCardsSection } from "@/components/admin/hub/sections/ShareCardsSection";
import { createMockHubDataSource } from "@/components/admin/hub/data/mock";
import { HUB_FIXTURES, fixtureFor } from "@/components/admin/hub/data/fixtures";
import { useHubDraft } from "@/components/admin/hub/HubDraftContext";
import { CANDIDATE_ENTITY, type CandidateData } from "@/lib/share-templates/shared/types";

// jsdom has no canvas: the candidates renderer is mocked and asserted on its
// inputs. `availability`, `applyOverridesToCandidate` and the family builders
// all run REAL — the mock is exactly the draw call.
const renderCandidate = jest.fn(async (..._args: unknown[]) => {});
const exportToBlob = jest.fn(async (..._args: unknown[]) => new Blob(["jpg"], { type: "image/jpeg" }));
jest.mock("@/lib/share-templates/render", () => ({
  renderCandidate: (...a: unknown[]) => renderCandidate(...a),
  exportToBlob: (...a: unknown[]) => exportToBlob(...a),
}));
jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));
const { toast: mockToast } = jest.requireMock("sonner");

// Storage is never reached: opening the panel checks each tile once (`probeShareImage`, stored by
// default), and Generate / Regenerate polls (`waitForShareImage`, resolving at once). Their own
// schedule is unit-tested in lib/share-templates.
const waitForShareImage = jest.fn(async (..._args: unknown[]) => true);
const probeShareImage = jest.fn(async (..._args: unknown[]) => "exists");
jest.mock("@/lib/share-templates/probe", () => ({
  waitForShareImage: (...a: unknown[]) => waitForShareImage(...a),
  probeShareImage: (...a: unknown[]) => probeShareImage(...a),
}));

const itemOf = (call: unknown[]): CandidateData => call[1] as CandidateData;

// Null by default: the site-wide CTA read stays off unless a test signs in.
let mockAccessToken: string | null = null;
jest.mock("@/hooks/useAccessToken", () => ({ useAccessToken: () => ({ accessToken: mockAccessToken }) }));
// The CTA reads ask for the session's token when they run (as `hubAction` does).
jest.mock("@/utils/auth", () => ({
  getFEAccessToken: async () => {
    if (!mockAccessToken) throw new Error("no session");
    return mockAccessToken;
  },
}));
// The site-wide CTA's Server Actions (read and save), as the Modify rail calls them.
const mockShareCardCta = jest.fn(async (..._a: unknown[]) => ({ success: true, data: { config: { defaults: {}, templates: {} } } }));
jest.mock("@/app/_shared/admin/hubActions", () => ({
  shareCardCtaAction: (...a: unknown[]) => mockShareCardCta(...a),
  saveShareCardCtaAction: jest.fn(),
}));
// The page's share link for the card footers (`useShareLink`'s batched Server Action): none, so the
// cards keep their default site label.
jest.mock("@/app/_shared/share/shareLinkActions", () => ({
  getShareLinksAction: async () => ({ success: true, data: { links: {} } }),
}));

beforeAll(() => {
  Object.defineProperty(URL, "createObjectURL", { value: jest.fn(() => "blob:mock"), writable: true });
  Object.defineProperty(URL, "revokeObjectURL", { value: jest.fn(), writable: true });
});
beforeEach(() => {
  // Reset the IMPLEMENTATION too, not just the calls: the stale-blob test
  // swaps in a never-settling render and must not leak it into its neighbours.
  renderCandidate.mockReset();
  renderCandidate.mockImplementation(async () => {});
  exportToBlob.mockClear();
  mockToast.error.mockClear();
  mockToast.success.mockClear();
  waitForShareImage.mockReset();
  waitForShareImage.mockImplementation(async () => true);
  probeShareImage.mockReset();
  probeShareImage.mockImplementation(async () => "exists");
});

/**
 * The Saylor-on-JRE fixture's snapshot facts make exactly these families
 * available: the five tones, milestone (333 votes clears the ladder and the
 * floor), voices/question/catalyst (real snapshot facts), invitation (always).
 * The four OUTCOME families hold no fact and are withheld with their reasons.
 */
/**
 * RESTATED for the v3 print set. The gallery renders in REGISTER order (it
 * always did; the old lists happened to be available-then-withheld), so the
 * ORDER and the AVAILABILITY are now asserted as two separate facts.
 */
const NOMINATION_ORDER = [
  "default", "casual", "thoughtful", "rally", "hype",
  "invitation", "milestone", "rally-poster", "to-the-host", "first-movers", "next-rung",
  "voices", "question", "catalyst", "confirmed", "episode-live", "video", "journey", "voters",
  "pledge-pot", "pledge-milestone", "pledge-backers", "pledge-backer", "pledge-founding",
];
/**
 * What the SNAPSHOT earns. Worth reading as a list of facts rather than as a
 * fixture: `first-movers` is withheld because 333 votes is far past the
 * small-count framing it exists for, and the four counting money families are
 * withheld because prod has no pledge — while `pledge-founding`, the ask that
 * carries no figures, is exactly the one that stands on an empty board.
 */
const AVAILABLE_NOMINATION = [
  "default", "casual", "thoughtful", "rally", "hype",
  "milestone", "voices", "question", "catalyst", "invitation",
  "voters", "next-rung", "to-the-host", "rally-poster", "pledge-founding",
];

describe("ShareCardsSection", () => {
  it("renders the nomination gallery: available families live to canvas, withheld ones greyed with the reason", async () => {
    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "nomination" });
    await screen.findByText("Auto cards");
    expect(screen.getByText("Custom Thumbnails")).toBeInTheDocument();
    // The retired HTML templates are no longer a strip in the hub.
    expect(screen.queryByText("Campaign cards")).not.toBeInTheDocument();

    const tiles = await screen.findAllByTestId("hub-family-tile");
    expect(tiles.map((t) => t.getAttribute("data-family"))).toEqual(NOMINATION_ORDER);
    for (const t of tiles) {
      const id = t.getAttribute("data-family")!;
      expect(t.getAttribute("data-available")).toBe(String(AVAILABLE_NOMINATION.includes(id)));
    }
    // Only the available ones ever touch the canvas.
    await waitFor(() => expect(renderCandidate).toHaveBeenCalledTimes(AVAILABLE_NOMINATION.length));
    // The five tone entries are one FAMILY with five sets of words, in storage order.
    const tones = renderCandidate.mock.calls.map(itemOf).filter((i) => i.kind === "nomination-default");
    expect(tones.map((i) => (i.data as { tone?: string }).tone)).toEqual(["default", "casual", "thoughtful", "rally", "hype"]);
    // A withheld family states its reason instead of a hollow card.
    expect(screen.getByText("No confirmed episode")).toBeInTheDocument();
    expect(screen.getByText("No published episode")).toBeInTheDocument();
    expect(screen.getByText("No approved video")).toBeInTheDocument();
    expect(screen.getAllByTestId("hub-upload-slot").length).toBe(9);
  });

  it("Regenerate on one SEO tile asks the server for that image only, then polls its URL into the tile", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const regenerateShareImage = jest.fn(async (..._a: unknown[]) => "https://cdn/share/gc.v1.abc.jpg");
    const source = { ...base, regenerateShareImage };
    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "nomination", source });
    await waitFor(() => expect(renderCandidate).toHaveBeenCalledTimes(AVAILABLE_NOMINATION.length));
    renderCandidate.mockClear();

    const casualTile = await screen.findByTestId((_, el) => el?.getAttribute("data-testid") === "hub-seo-tile" && el.getAttribute("data-code") === "gc");
    await waitFor(() => expect(casualTile.getAttribute("data-status")).toBe("ready"));
    fireEvent.click(within(casualTile).getByRole("button", { name: "Regenerate" }));

    await waitFor(() => expect(regenerateShareImage).toHaveBeenCalledTimes(1));
    expect(regenerateShareImage.mock.calls[0].slice(1)).toEqual(["nomination.casual", "light"]);
    expect(waitForShareImage).toHaveBeenLastCalledWith("https://cdn/share/gc.v1.abc.jpg", expect.objectContaining({ signal: expect.any(AbortSignal) }));
    await waitFor(() => expect(mockToast.success).toHaveBeenCalledWith("Image redrawn."));
    // The redrawn image is shown with a version param, so the browser fetches the new bytes.
    expect(within(casualTile).getByRole("img").getAttribute("src")).toMatch(/^https:\/\/cdn\/share\/gc\.v1\.abc\.jpg\?v=/);
    // Nothing is drawn in the browser for it.
    expect(renderCandidate).not.toHaveBeenCalled();
  });

  it("applying an image override re-renders the families with the override, resolved for the canvas", async () => {
    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "podcast" });
    // The five print families joined: on the JRE snapshot the board, duel and
    // podium earn their facts, while the WALL wants four ranked guests (the
    // snapshot keeps three) and the CROWD wants a public voter (the podcast
    // snapshot has none), so both are withheld.
    await waitFor(() => expect(renderCandidate).toHaveBeenCalledTimes(5));
    fireEvent.change(screen.getByLabelText("Podcast art URL"), { target: { value: "https://example.com/art.jpg" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(renderCandidate.mock.calls.length).toBeGreaterThanOrEqual(10));
    // RESTATED, and stronger than it was: the podcast page now offers five more
    // families, so "the LAST call carried the override" no longer names a
    // particular kind. Assert what the test was always about — every family
    // re-rendered after Apply is drawing the admin's artwork.
    const after = renderCandidate.mock.calls.slice(5).map(itemOf);
    expect(after.length).toBeGreaterThanOrEqual(5);
    for (const item of after) {
      expect(CANDIDATE_ENTITY[item.kind]).toBe("podcast");
      expect((item.data as { podcast: { imageUrl: string | null } }).podcast.imageUrl).toBe("https://example.com/art.jpg");
    }
  });

  it("the CTA controls drive the previews: Apply re-renders every family with the pair on its data", async () => {
    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "podcast" });
    await waitFor(() => expect(renderCandidate).toHaveBeenCalledTimes(5));
    fireEvent.change(screen.getByLabelText("Button style"), { target: { value: "gold" } });
    fireEvent.change(screen.getByLabelText("Button text"), { target: { value: "Back this conversation" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => {
      const last = itemOf(renderCandidate.mock.calls[renderCandidate.mock.calls.length - 1]);
      expect((last.data as { cta?: unknown }).cta).toEqual({ label: "Back this conversation", style: "gold" });
    });
  });

  it("the download is a JPEG named after the entity kind and family, labelled from the copy registry", async () => {
    // jsdom has no toBlob: hand back a blob so the anchor path runs.
    const toBlob = jest.fn(function (this: HTMLCanvasElement, cb: (b: Blob | null) => void, ..._rest: unknown[]) { cb(new Blob(["jpg"])); });
    Object.defineProperty(HTMLCanvasElement.prototype, "toBlob", { value: toBlob, writable: true });
    const names: string[] = [];
    const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });

    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "podcast" });
    const buttons = await screen.findAllByRole("button", { name: "Download image" });
    await waitFor(() => expect(buttons[0]).toBeEnabled());
    fireEvent.click(buttons[0]);
    // .jpg, not .png: the stored cards and the composer blob are JPEG — one format.
    expect(names).toEqual(["podcast-default-light.jpg"]);
    expect(toBlob.mock.calls[0][1]).toBe("image/jpeg");
    click.mockRestore();
  });

  it("an override change invalidates the rendered blobs: no stale card can be handed to the composer", async () => {
    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "podcast" });
    const buttons = await screen.findAllByRole("button", { name: "Use in Composer" });
    await waitFor(() => expect(buttons[0]).toBeEnabled());

    // The next generation's renders never settle: the window between Apply and
    // the new blobs is exactly where a stale handoff would live.
    renderCandidate.mockImplementation(() => new Promise(() => {}));
    fireEvent.change(screen.getByLabelText("Podcast art URL"), { target: { value: "https://example.com/new-art.jpg" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(screen.getAllByRole("button", { name: "Use in Composer" })[0]).toBeDisabled());
  });

  it("Use in Composer hands the composer the rendered blob as a preview and the registry card to draw, and jumps to it", async () => {
    const go = jest.fn();
    const create = URL.createObjectURL as jest.Mock;
    function DraftProbe() {
      const { card } = useHubDraft();
      return <output data-testid="draft">{card ? JSON.stringify(card) : ""}</output>;
    }
    await renderWithHub(
      <>
        <ShareCardsSection onGoToSection={go} />
        <DraftProbe />
      </>,
      { kind: "podcast" },
    );
    const buttons = await screen.findAllByRole("button", { name: "Use in Composer" });
    // The family tiles' buttons come first; they enable once the render + blob export land.
    await waitFor(() => expect(buttons[0]).toBeEnabled());
    create.mockClear();
    fireEvent.click(buttons[0]);
    expect(go).toHaveBeenCalledWith("compose");
    // A NEW object URL from the rendered blob — not the preview's own, which is
    // revoked when this section unmounts on the jump.
    expect(create).toHaveBeenCalledWith(expect.any(Blob));
    // The post asks the server to draw the same registry entry; the blob is only the preview.
    expect(JSON.parse(screen.getByTestId("draft").textContent!)).toEqual({
      url: "blob:mock",
      label: "Podcast · default",
      image: { image: "podcast.default", theme: "light" },
    });
  });

  it("podcast and speaker pages have no custom uploads: the nine slots are the nomination page's alone", async () => {
    for (const kind of ["speaker", "podcast"] as const) {
      const { unmount } = await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind });
      await screen.findByText("Auto cards");
      expect(screen.queryByText("Custom uploads")).not.toBeInTheDocument();
      expect(screen.queryAllByTestId("hub-upload-slot")).toHaveLength(0);
      expect(screen.queryAllByTestId("hub-seo-upload-tile")).toHaveLength(0);
      unmount();
    }
  });

  it("a persisted save keeps a field the admin never touched, and genuinely clears one they blank", async () => {
    // Own source (not the one renderWithHub would create) so it can be read
    // directly and reused across an unmount/remount without a fresh QueryClient
    // masking whether the SAVE payload -- not just the live preview -- was right.
    const source = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const entity = fixtureFor("podcast").entity;
    await source.saveShareOverrides(entity, { podcastImageUrl: "https://example.com/seeded.jpg" }, true);

    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "podcast", source });
    await waitFor(() => expect(renderCandidate).toHaveBeenCalled());

    // Edit only the speaker field and save -- the untouched, already-seeded
    // podcast field must survive (the Critical fix: form seeded from persisted).
    fireEvent.change(screen.getByLabelText("Speaker photo URL"), { target: { value: "https://example.com/speaker.jpg" } });
    fireEvent.click(screen.getByLabelText("Save as this page's share image"));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(async () => {
      const saved = (await source.cards(entity)).overrides;
      expect(saved).toEqual({
        speakerImageUrl: "https://example.com/speaker.jpg",
        podcastImageUrl: "https://example.com/seeded.jpg",
      });
    });

    // Now blank the podcast field and save again -- it must be genuinely
    // removed, not persisted as an empty string.
    fireEvent.change(screen.getByLabelText("Podcast art URL"), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(async () => {
      const saved = (await source.cards(entity)).overrides;
      expect(saved).toEqual({ speakerImageUrl: "https://example.com/speaker.jpg" });
    });
  });

  /**
   * CTA persistence, the storage half (the preview half is pinned above): the
   * round trip (seed from persisted, edit, save, read back) is the contract.
   */
  it("round-trips the CTA label and style through a persisted save", async () => {
    const source = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const entity = fixtureFor("podcast").entity;

    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "podcast", source });
    await waitFor(() => expect(renderCandidate).toHaveBeenCalled());

    fireEvent.change(screen.getByLabelText("Button style"), { target: { value: "gold" } });
    fireEvent.change(screen.getByLabelText("Button text"), { target: { value: "Back this conversation" } });
    fireEvent.click(screen.getByLabelText("Save as this page's share image"));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(async () => {
      expect((await source.cards(entity)).overrides).toEqual({
        ctaStyle: "gold",
        ctaLabel: "Back this conversation",
      });
    });
  });

  it("a preset chip writes exactly the text it shows, and the input is capped at 40", async () => {
    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "podcast" });
    await waitFor(() => expect(renderCandidate).toHaveBeenCalled());

    const input = screen.getByLabelText("Button text") as HTMLInputElement;
    expect(input.maxLength).toBe(40);

    const chip = screen.getByRole("button", { name: "Vote now" });
    fireEvent.click(chip);
    expect(input.value).toBe("Vote now");
    fireEvent.click(screen.getByRole("button", { name: "Nominate" }));
    expect(input.value).toBe("Nominate");
  });

  it("clearing the style removes it rather than storing a blank", async () => {
    const source = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const entity = fixtureFor("podcast").entity;
    await source.saveShareOverrides(entity, { ctaStyle: "gold", ctaLabel: "Vote now" }, true);

    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "podcast", source });
    await waitFor(() => expect(renderCandidate).toHaveBeenCalled());
    // Seeded from what was persisted, so a field nobody touched survives Apply.
    await waitFor(() => expect((screen.getByLabelText("Button style") as HTMLSelectElement).value).toBe("gold"));

    fireEvent.change(screen.getByLabelText("Button style"), { target: { value: "" } });
    fireEvent.click(screen.getByLabelText("Save as this page's share image"));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(async () => {
      expect((await source.cards(entity)).overrides).toEqual({ ctaLabel: "Vote now" });
    });
  });

  /**
   * The carousel route says something an admin has to act on — whether the saved
   * order still stands or the carousel may have been cleared. Swallowing it for
   * the generic failure threw away the exact sentence the route was written to
   * produce, and left the admin with no way to know which state they are in.
   */
  it("carries the carousel route's own message into the toast", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const src = {
      ...base,
      saveCarousel: async () => {
        throw new Error("The carousel could not be saved and may have been cleared. Reload and set the order again.");
      },
    };
    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "nomination", source: src });
    await waitFor(() => expect(renderCandidate).toHaveBeenCalled());

    // Any edit reveals Save order (it only renders once the local order differs).
    fireEvent.click(screen.getAllByRole("button", { name: /carousel/i })[0]);
    fireEvent.click(await screen.findByRole("button", { name: "Save order" }));

    await waitFor(() =>
      expect(mockToast.error).toHaveBeenCalledWith(
        "The carousel could not be saved and may have been cleared. Reload and set the order again.",
      ),
    );
  });

  it("offers exactly the five styles the renderer can draw, plus a way back to the default", async () => {
    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "podcast" });
    const select = (await screen.findByLabelText("Button style")) as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual([
      "",
      "primary",
      "gold",
      "goldOutline",
      "secondary",
      "none",
    ]);
  });
});

describe("ShareCardsSection — site-wide CTA (Modify)", () => {
  it("Modify on a tile opens the docked CTA rail on that tile's template", async () => {
    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "nomination" });
    const tiles = await screen.findAllByTestId("hub-family-tile");
    expect(screen.queryByTestId("cta-rail")).not.toBeInTheDocument();

    const casual = tiles.find((t) => t.getAttribute("data-family") === "casual")!;
    fireEvent.click(within(casual).getByRole("button", { name: /Modify the CTA for/ }));

    const rail = await screen.findByTestId("cta-rail");
    // The five tones are ONE template: the rail edits it and says so.
    expect((within(rail).getByLabelText("Editing") as HTMLSelectElement).value).toBe("nomination-default");
    expect(within(rail).getByText(/to 5 cards here: Default, Casual, Thoughtful, Rally, Hype/)).toBeInTheDocument();
    expect(casual.getAttribute("data-cta-editing")).toBe("true");

    fireEvent.click(within(rail).getByRole("button", { name: "Collapse CTA settings" }));
    expect(screen.queryByTestId("cta-rail")).not.toBeInTheDocument();
  });

  it("the rail's draft redraws the tiles of the template being edited, live", async () => {
    mockAccessToken = "token";
    try {
      await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "nomination" });
      const tiles = await screen.findAllByTestId("hub-family-tile");
      const casual = tiles.find((t) => t.getAttribute("data-family") === "casual")!;
      fireEvent.click(within(casual).getByRole("button", { name: /Modify the CTA for/ }));
      const rail = await screen.findByTestId("cta-rail");
      await waitFor(() => expect(within(rail).queryByText(/Loading saved settings/)).not.toBeInTheDocument());

      renderCandidate.mockClear();
      fireEvent.change(within(rail).getAllByRole("textbox")[0], { target: { value: "Back this pick" } });
      await waitFor(() => {
        const drawn = renderCandidate.mock.calls.filter((c) => {
          const opts = c[3] as { ctaConfig?: { defaults: { label?: string } } } | undefined;
          return opts?.ctaConfig?.defaults.label === "Back this pick";
        });
        // The five tone tiles redraw; no other template does.
        expect(drawn.map(itemOf).every((i) => i.kind === "nomination-default")).toBe(true);
        expect(drawn.length).toBe(5);
      });
      expect(mockShareCardCta).toHaveBeenCalledWith("token");
    } finally {
      mockAccessToken = null;
    }
  });

  it("a podcast manager gets no Modify: the site-wide config is admin-only", async () => {
    const { renderWithHub } = jest.requireActual("./testUtils");
    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "podcast", viewer: "manager" });
    await screen.findAllByTestId("hub-family-tile");
    expect(screen.queryByRole("button", { name: /Modify the CTA for/ })).not.toBeInTheDocument();
  });
});

describe("ShareCardsSection — SEO preview (the registry's og images)", () => {
  const tileOf = (code: string) =>
    screen.getAllByTestId("hub-seo-tile").find((t) => t.getAttribute("data-code") === code)!;

  it("opening draws nothing: one tile per og entry, a skeleton while storage is checked, then the image", async () => {
    let answer: (state: string) => void = () => {};
    probeShareImage.mockImplementation(() => new Promise<string>((r) => { answer = r; }));
    const regenerateShareImage = jest.fn(async (..._a: unknown[]) => "https://cdn/pd.jpg");
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "podcast", source: { ...base, regenerateShareImage } });

    await waitFor(() => expect(screen.getAllByTestId("hub-seo-tile").map((t) => t.getAttribute("data-code"))).toEqual(["pd"]));
    await waitFor(() => expect(probeShareImage).toHaveBeenCalledTimes(1));
    expect(tileOf("pd").getAttribute("data-status")).toBe("checking");
    expect(within(tileOf("pd")).queryByRole("img")).not.toBeInTheDocument();
    expect(within(tileOf("pd")).getByText("Checking storage")).toBeInTheDocument();

    await act(async () => answer("exists"));
    await waitFor(() => expect(tileOf("pd").getAttribute("data-status")).toBe("ready"));
    expect(within(tileOf("pd")).getByRole("img").getAttribute("src")).toContain("/pd.jpg");
    // The page default carries the badge; there is nothing else to pick.
    expect(within(tileOf("pd")).getByText("Default image")).toBeInTheDocument();
    // Opening the hub never asks for a draw.
    expect(regenerateShareImage).not.toHaveBeenCalled();
    expect(waitForShareImage).not.toHaveBeenCalled();
  });

  it("a missing image shows 'Not made yet' with Generate, which draws it and waits for a file written since", async () => {
    probeShareImage.mockImplementation(async (...a: unknown[]) => ((a[0] as string).endsWith("/gt.jpg") ? "missing" : "exists"));
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const regenerateShareImage = jest.fn(async (..._a: unknown[]) => "https://cdn/gt.jpg");
    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "nomination", source: { ...base, regenerateShareImage } });

    await waitFor(() => expect(tileOf("gt").getAttribute("data-status")).toBe("absent"));
    expect(within(tileOf("gt")).getByText("Not made yet.")).toBeInTheDocument();
    expect(tileOf("gd").getAttribute("data-status")).toBe("ready");
    expect(regenerateShareImage).not.toHaveBeenCalled();

    fireEvent.click(within(tileOf("gt")).getByRole("button", { name: "Generate" }));
    await waitFor(() => expect(tileOf("gt").getAttribute("data-status")).toBe("ready"));
    expect(regenerateShareImage.mock.calls[0].slice(1)).toEqual(["nomination.thoughtful", "light"]);
    expect(waitForShareImage).toHaveBeenCalledWith("https://cdn/gt.jpg", expect.objectContaining({ since: expect.any(Number) }));
    // The same address as before the redraw: the tile names the fire time so the browser fetches the new bytes.
    expect(within(tileOf("gt")).getByRole("img").getAttribute("src")).toMatch(/^https:\/\/cdn\/gt\.jpg\?v=/);
  });

  it("shows the designed failure state when a draw never lands, and Try again draws it again", async () => {
    waitForShareImage.mockImplementationOnce(async () => false);
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const regenerateShareImage = jest.fn(async (..._a: unknown[]) => "https://cdn/gt.jpg");
    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "nomination", source: { ...base, regenerateShareImage } });
    await waitFor(() => expect(tileOf("gt").getAttribute("data-status")).toBe("ready"));
    fireEvent.click(within(tileOf("gt")).getByRole("button", { name: "Regenerate" }));
    await waitFor(() => expect(tileOf("gt").getAttribute("data-status")).toBe("failed"));
    expect(within(tileOf("gt")).getByText("This image did not appear in time.")).toBeInTheDocument();
    fireEvent.click(within(tileOf("gt")).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(tileOf("gt").getAttribute("data-status")).toBe("ready"));
    expect(regenerateShareImage).toHaveBeenCalledTimes(2);
  });

  it("a page with nothing to draw says so in the tile instead of checking", async () => {
    const source = createMockHubDataSource({
      fixtures: HUB_FIXTURES.map((f) => (f.entity.kind === "speaker" ? { ...f, storedImages: { sd: null } } : f)),
      adminEmail: "ankit@dlogos.xyz",
    });
    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "speaker", source });
    await waitFor(() => expect(tileOf("sd").getAttribute("data-status")).toBe("failed"));
    expect(within(tileOf("sd")).getByText("There is no image to draw for this page yet.")).toBeInTheDocument();
    expect(waitForShareImage).not.toHaveBeenCalled();
  });

  it("a refused read is stated once, with a way to try again", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const storedShareImages = jest
      .fn()
      .mockRejectedValueOnce(new Error("Too many requests. Try again in a minute."))
      .mockImplementation(base.storedShareImages);
    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "podcast", source: { ...base, storedShareImages } });

    const alert = await screen.findByTestId("hub-seo-error");
    expect(alert).toHaveTextContent("Too many requests. Try again in a minute.");
    expect(tileOf("pd").getAttribute("data-status")).toBe("failed");
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(tileOf("pd").getAttribute("data-status")).toBe("ready"));
    expect(screen.queryByTestId("hub-seo-error")).not.toBeInTheDocument();
  });

  it("the theme switch shows the dark twins, and the picker saves the chosen token", async () => {
    const source = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const entity = fixtureFor("nomination").entity;
    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "nomination", source });

    await waitFor(() => expect(tileOf("gd").getAttribute("data-status")).toBe("ready"));
    fireEvent.click(screen.getByRole("radio", { name: "Dark" }));
    await waitFor(() =>
      expect(screen.getAllByTestId("hub-seo-tile").map((t) => t.getAttribute("data-code"))).toEqual(["gdd", "gcd", "gtd", "grd", "ghd"]),
    );
    await waitFor(() => expect(tileOf("ghd").getAttribute("data-status")).toBe("ready"));
    fireEvent.click(within(tileOf("ghd")).getByRole("button", { name: "Set as default" }));

    await waitFor(async () => expect((await source.cards(entity)).overrides.seoDefaultVariant).toBe("ghd"));
    await waitFor(() => expect(within(tileOf("ghd")).getByText("Default image")).toBeInTheDocument());
  });

  it("the nomination's uploaded custom slots join the picker", async () => {
    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "nomination" });
    const uploads = await screen.findAllByTestId("hub-seo-upload-tile");
    expect(uploads.map((t) => t.getAttribute("data-code"))).toEqual(["c1", "c2", "c3", "c4", "c5", "c7"]);
  });

  it("Regenerate all fires one redraw per tile of the shown theme and says so once", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const regenerateShareImage = jest.fn(async (..._a: unknown[]) => "https://cdn/x.jpg");
    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "nomination", source: { ...base, regenerateShareImage } });
    await waitFor(() => expect(tileOf("gh").getAttribute("data-status")).toBe("ready"));

    fireEvent.click(screen.getByRole("button", { name: "Regenerate all" }));
    await waitFor(() => expect(mockToast.success).toHaveBeenCalledWith("Redrawing 5 images. Each tile updates when its image is ready."));
    expect(regenerateShareImage.mock.calls.map((c) => c[1])).toEqual([
      "nomination.default", "nomination.casual", "nomination.thoughtful", "nomination.rally", "nomination.hype",
    ]);
    // Quiet per tile: one summary, no five toasts.
    expect(mockToast.success).not.toHaveBeenCalledWith("Image redrawn.");
  });
});

describe("ShareCardsSection — what the composer can post", () => {
  it("a family the server cannot draw from base facts says so instead of offering Use in Composer", async () => {
    await renderWithHub(<ShareCardsSection onGoToSection={() => {}} />, { kind: "nomination" });
    const tiles = await screen.findAllByTestId("hub-family-tile");
    const tile = (id: string) => tiles.find((t) => t.getAttribute("data-family") === id)!;
    // Voices, the question and the catalyst are read in the browser; the server draws only the base facts.
    for (const id of ["voices", "question", "catalyst"]) {
      expect(within(tile(id)).queryByRole("button", { name: "Use in Composer" })).not.toBeInTheDocument();
      expect(within(tile(id)).getByTestId("hub-family-not-postable")).toHaveTextContent("Preview only.");
    }
    // The tones and the counted cards need only the pair and the count.
    for (const id of ["default", "milestone", "invitation"]) {
      expect(within(tile(id)).getByRole("button", { name: "Use in Composer" })).toBeInTheDocument();
      expect(within(tile(id)).queryByTestId("hub-family-not-postable")).not.toBeInTheDocument();
    }
  });
});
