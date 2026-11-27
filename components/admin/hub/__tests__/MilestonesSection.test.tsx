// components/admin/hub/__tests__/MilestonesSection.test.tsx
import React from "react";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { renderWithHub } from "./testUtils";
import { MilestonesSection } from "@/components/admin/hub/sections/MilestonesSection";
import { createMockHubDataSource } from "@/components/admin/hub/data/mock";
import { HUB_FIXTURES } from "@/components/admin/hub/data/fixtures";
import type { HubPost } from "@/components/admin/hub/types";

// jest.mock factories cannot reference an out-of-scope const without hitting the
// TDZ (the mock call is hoisted above this file's own declarations) -- build the
// mock inline, exactly like ShareCardsSection.test.tsx, then grab a handle to it
// via requireMock for the assertions below.
jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));
const { toast: mockToast } = jest.requireMock("sonner");

describe("MilestonesSection", () => {
  it("lists one row per rule of this kind with fired / next state and the resolved text", async () => {
    await renderWithHub(<MilestonesSection />, { kind: "nomination" });
    const rows = await screen.findAllByTestId("hub-rule");
    expect(rows.length).toBe(5);
    const votes = rows.find((r) => within(r).queryByText("Votes"))!;
    expect(votes.textContent).toMatch(/Fired at 300/);
    expect(votes.textContent).toMatch(/Next at 500/);
    expect(votes.textContent).toMatch(/333 fans want @saylor on The Joe Rogan Experience/);
  });

  it("test mode banner is shown and Post test records a test row", async () => {
    await renderWithHub(<MilestonesSection />, { kind: "nomination" });
    await screen.findByText(/Test mode/);
    const rows = await screen.findAllByTestId("hub-rule");
    const votes = rows.find((r) => within(r).queryByText("Votes"))!;
    fireEvent.click(within(votes).getByRole("button", { name: "Post test" }));
    await waitFor(() => expect(screen.getAllByText("Test").length).toBeGreaterThan(0));
    expect(mockToast.mock.calls.flat().join(" ")).toMatch(/Nothing was posted/);
  });

  it("the preview follows the live draft, flags it as unsaved, and Mute flags the row", async () => {
    await renderWithHub(<MilestonesSection />, { kind: "podcast" });
    const rows = await screen.findAllByTestId("hub-rule");
    const momentum = rows.find((r) => within(r).queryByText("Momentum"))!;
    // Typing alone moves the preview: "Post now" sends what is on screen, so the
    // screen has to show the draft rather than the last saved text.
    fireEvent.change(within(momentum).getByLabelText("Text for this page"), { target: { value: "Custom text {{vote_count}}" } });
    await waitFor(() => expect(momentum.textContent).toMatch(/Custom text 61/));
    expect(momentum.textContent).toMatch(/Unsaved text/);
    fireEvent.click(within(momentum).getByRole("button", { name: "Save text" }));
    await waitFor(() => expect(momentum.textContent).not.toMatch(/Unsaved text/));
    expect(momentum.textContent).toMatch(/Custom text 61/);
    fireEvent.click(within(momentum).getByRole("button", { name: "Mute for this page" }));
    await waitFor(() => expect(momentum.textContent).toMatch(/Muted for this page/));
  });

  /**
   * The live source rejects posting with a SENTENCE ("Milestone posting arrives
   * with the next release."). Swallowing it for the generic "That did not go
   * through" left the admin with no way to tell a wired-but-broken post from one
   * that was never wired.
   */
  it("shows the source's own reject message rather than the generic failure", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const src = {
      ...base,
      milestones: async (e: Parameters<typeof base.milestones>[0]) => ({
        ...(await base.milestones(e)),
        config: { enabled: true, testMode: true },
      }),
      post: async () => { throw new Error("Milestone posting arrives with the next release."); },
      saveMilestoneOverride: async () => { throw new Error("That page could not be identified. Reload and try again."); },
    };
    await renderWithHub(<MilestonesSection />, { kind: "podcast", source: src });
    const rows = await screen.findAllByTestId("hub-rule");
    const momentum = rows.find((r) => within(r).queryByText("Momentum"))!;

    fireEvent.click(within(momentum).getByRole("button", { name: "Post test" }));
    await waitFor(() =>
      expect(mockToast.error).toHaveBeenCalledWith("Milestone posting arrives with the next release."),
    );

    fireEvent.click(within(momentum).getByRole("button", { name: "Save text" }));
    await waitFor(() =>
      expect(mockToast.error).toHaveBeenCalledWith("That page could not be identified. Reload and try again."),
    );
  });

  it("falls back to the generic failure when the rejection carries no message", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const src = {
      ...base,
      milestones: async (e: Parameters<typeof base.milestones>[0]) => ({
        ...(await base.milestones(e)),
        config: { enabled: true, testMode: true },
      }),
      post: async () => { throw new Error(""); },
    };
    await renderWithHub(<MilestonesSection />, { kind: "podcast", source: src });
    const rows = await screen.findAllByTestId("hub-rule");
    const momentum = rows.find((r) => within(r).queryByText("Momentum"))!;
    fireEvent.click(within(momentum).getByRole("button", { name: "Post test" }));
    await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith("That did not go through. Try again."));
  });

  /**
   * A doomed click is worse than a disabled button: the admin composes, sends, and
   * only then learns nothing can go out. The state is stated up front instead.
   */
  it("disables both post controls, with the reason on them, when posting is off", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const src = {
      ...base,
      milestones: async (e: Parameters<typeof base.milestones>[0]) => ({
        ...(await base.milestones(e)),
        config: { enabled: false, testMode: true },
      }),
    };
    await renderWithHub(<MilestonesSection />, { kind: "podcast", source: src });
    const rows = await screen.findAllByTestId("hub-rule");
    const momentum = rows.find((r) => within(r).queryByText("Momentum"))!;
    const postNow = within(momentum).getByRole("button", { name: "Post now" });
    const postTest = within(momentum).getByRole("button", { name: "Post test" });

    expect(postNow).toBeDisabled();
    expect(postTest).toBeDisabled();
    expect(postNow.getAttribute("title")).toMatch(/Posting is off/);
    // The rest of the row still works: an override is page config, not a post.
    expect(within(momentum).getByRole("button", { name: "Save text" })).not.toBeDisabled();
  });

  /**
   * `posting` is a post row's FIRST state — the worker writes it before it calls
   * X — so it is what a poll during a send returns. It was missing from the chip
   * map, which rendered a blank chip for exactly the window an admin watches.
   */
  it("an in-flight post reads as Sending rather than as a blank chip", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const src = {
      ...base,
      milestones: async (e: Parameters<typeof base.milestones>[0]) => {
        const v = await base.milestones(e);
        v.history.unshift({ id: "inflight", ruleKey: "podcast.votes", content: "On its way.", cardUrl: null, postedAt: new Date().toISOString(), status: "posting", tweetUrl: null, isTest: false, source: "manual", postedBy: "ankit@dlogos.xyz" });
        return v;
      },
    };
    await renderWithHub(<MilestonesSection />, { kind: "podcast", source: src });
    expect(await screen.findByText("Sending")).toBeInTheDocument();
  });

  /**
   * A metric this page cannot read is a HOLE. Five rules always report null
   * (the leaderboard set, a new nomination's first votes, a featured comment, a
   * catalyst joining, and the pledged total, which has no detector at all), and
   * rendering any of them as 0 would put a figure on the page nobody counted.
   */
  it("renders an unread metric as a hole, never as zero", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const src = {
      ...base,
      milestones: async (e: Parameters<typeof base.milestones>[0]) => {
        const v = await base.milestones(e);
        return { ...v, rules: v.rules.map((r) => (r.ruleKey === "podcast.new_nomination" ? { ...r, current: null, nextAt: null } : r)) };
      },
    };
    await renderWithHub(<MilestonesSection />, { kind: "podcast", source: src });
    const rows = await screen.findAllByTestId("hub-rule");
    const newNomination = rows.find((r) => within(r).queryByText("New nomination"))!;
    expect(newNomination.textContent).toMatch(/Not measured\./);
    expect(newNomination.textContent).not.toMatch(/now 0\b/);
    // ... and it cannot be posted either: there is no figure to announce.
    expect(within(newNomination).getByRole("button", { name: "Post now" })).toBeDisabled();
  });

  /**
   * The poster closes an event with a reason when it declines to send one. The
   * rung is recorded either way, so without the note the row reads "Fired at 10"
   * for a milestone nobody can prove went out. It is a needs-a-person state, not
   * a failure.
   */
  it("shows the poster's note beside the rung it was recorded against", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const src = {
      ...base,
      milestones: async (e: Parameters<typeof base.milestones>[0]) => {
        const v = await base.milestones(e);
        return {
          ...v,
          rules: v.rules.map((r) =>
            r.ruleKey === "podcast.votes" ? { ...r, firedNote: "prior attempt unresolved: post 9f2 is ambiguous" } : r,
          ),
        };
      },
    };
    await renderWithHub(<MilestonesSection />, { kind: "podcast", source: src });
    const rows = await screen.findAllByTestId("hub-rule");
    const votes = rows.find((r) => within(r).queryByText("Votes across nominations"))!;
    expect(votes.textContent).toMatch(/The poster left a note/);
    expect(votes.textContent).toMatch(/prior attempt unresolved: post 9f2 is ambiguous/);
    // The rest of the rows are unmarked, so the note cannot read as decoration.
    const nominations = rows.find((r) => within(r).queryByText("Guests nominated"))!;
    expect(nominations.textContent).not.toMatch(/The poster left a note/);
  });

  /**
   * `muted` is one flag over two causes: this page's own mute, and the rule being
   * off for every page. The view cannot tell them apart, so the switch says so
   * rather than promising that unmuting is enough.
   */
  it("says a muted rule may be off everywhere, rather than promising unmute is enough", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const src = {
      ...base,
      milestones: async (e: Parameters<typeof base.milestones>[0]) => {
        const v = await base.milestones(e);
        return { ...v, rules: v.rules.map((r) => (r.ruleKey === "podcast.votes" ? { ...r, muted: true } : r)) };
      },
    };
    await renderWithHub(<MilestonesSection />, { kind: "podcast", source: src });
    const rows = await screen.findAllByTestId("hub-rule");
    const votes = rows.find((r) => within(r).queryByText("Votes across nominations"))!;
    expect(votes.textContent).toMatch(/off for every page/);
    expect(within(votes).getByRole("button", { name: "Unmute" }).getAttribute("title")).toMatch(/off for every page/);
    const nominations = rows.find((r) => within(r).queryByText("Guests nominated"))!;
    expect(nominations.textContent).not.toMatch(/off for every page/);
  });

  /**
   * `resolveMilestoneTemplate` replaces an unknown token with the empty string,
   * so a typo posts a sentence with a hole in it. The server checks this too and
   * stays authoritative; this is the earlier telling, before a round trip.
   */
  it("refuses to save a template naming a token the rule does not hydrate", async () => {
    const saveMilestoneOverride = jest.fn();
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    await renderWithHub(<MilestonesSection />, { kind: "podcast", source: { ...base, saveMilestoneOverride } });
    const rows = await screen.findAllByTestId("hub-rule");
    const momentum = rows.find((r) => within(r).queryByText("Momentum"))!;

    fireEvent.change(within(momentum).getByLabelText("Text for this page"), { target: { value: "Now {{shows_count}} {{link}}" } });
    await waitFor(() => expect(momentum.textContent).toMatch(/Unknown token for this rule: \{\{shows_count\}\}/));
    fireEvent.click(within(momentum).getByRole("button", { name: "Save text" }));
    await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith(expect.stringContaining("{{shows_count}}")));
    expect(saveMilestoneOverride).not.toHaveBeenCalled();
  });

  /**
   * The post route queues a job, so the row does not exist yet. The placeholder
   * the source synthesises has to reach the history, or an admin clicks Post and
   * watches nothing happen.
   */
  it("puts the row a post queued at the top of the history", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const src = {
      ...base,
      post: async (_e: Parameters<typeof base.post>[0], input: Parameters<typeof base.post>[1]) => ({
        post: {
          id: "pending:job-9", ruleKey: input.ruleKey, ruleLabel: "Momentum", content: input.text, cardUrl: null,
          postedAt: new Date().toISOString(), status: "posting" as const, tweetUrl: null, isTest: input.test,
          source: "manual" as const, postedBy: null,
        },
        message: "Queued.",
      }),
    };
    await renderWithHub(<MilestonesSection />, { kind: "podcast", source: src });
    const rows = await screen.findAllByTestId("hub-rule");
    const momentum = rows.find((r) => within(r).queryByText("Momentum"))!;
    fireEvent.click(within(momentum).getByRole("button", { name: "Post now" }));

    expect(await screen.findByText("Sending")).toBeInTheDocument();
    expect(mockToast.mock.calls.flat()).toContain("Queued.");
  });

  it("an ambiguous post shows Verify on X with the operator actions, never an automatic retry", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const src = {
      ...base,
      milestones: async (e: Parameters<typeof base.milestones>[0]) => {
        const v = await base.milestones(e);
        v.history.unshift({ id: "amb", ruleKey: "podcast.votes", content: "The request went out.", cardUrl: null, postedAt: new Date().toISOString(), status: "ambiguous", tweetUrl: null, isTest: false, source: "auto", postedBy: null });
        return v;
      },
    };
    await renderWithHub(<MilestonesSection />, { kind: "podcast", source: src });
    // All, not one: the show's own fixture already carries an unresolved post, so
    // this page legitimately has two.
    expect((await screen.findAllByText("Verify on X")).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Mark posted" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Retry" }).length).toBeGreaterThan(0);
  });

  describe("resolving a post by hand", () => {
    /** A history carrying one row in the given status, and nothing else. */
    function sourceWithPost(status: "ambiguous" | "failed" | "sent", extra: Partial<HubPost> = {}) {
      const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
      return {
        ...base,
        // Typed by their parameters so the assertions below can read them: an
        // inferred zero-arg mock has no call tuple to index into.
        markPosted: jest.fn(async (_entity: unknown, _postId: string, _tweetUrl: string) => "Marked as posted."),
        retryPost: jest.fn(async (_entity: unknown, _postId: string) => "Queued a new post. The failed one stays on the record."),
        milestones: async (e: Parameters<typeof base.milestones>[0]) => {
          const v = await base.milestones(e);
          return {
            ...v,
            history: [{
              id: "p1", ruleKey: "podcast.votes" as const, ruleLabel: "Votes across nominations",
              content: "The request went out.", cardUrl: null, postedAt: new Date().toISOString(),
              status, tweetUrl: null, isTest: false, source: "auto" as const, postedBy: null, ...extra,
            }],
          };
        },
      };
    }

    afterEach(() => { delete (window as { prompt?: unknown }).prompt; });

    it("asks for the post URL and hands the route's own sentence back", async () => {
      const src = sourceWithPost("ambiguous");
      (window as unknown as { prompt: () => string }).prompt = jest.fn(() => "  https://x.com/dlogosxyz/status/123  ");
      await renderWithHub(<MilestonesSection />, { kind: "podcast", source: src });

      fireEvent.click(await screen.findByRole("button", { name: "Mark posted" }));
      await waitFor(() => expect(src.markPosted).toHaveBeenCalled());
      // Trimmed, because a pasted URL routinely carries whitespace and the route
      // would answer "that does not look like a link to a tweet".
      expect(src.markPosted.mock.calls[0][2]).toBe("https://x.com/dlogosxyz/status/123");
      expect(src.markPosted.mock.calls[0][1]).toBe("p1");
      await waitFor(() => expect(mockToast.mock.calls.flat()).toContain("Marked as posted."));
    });

    it("does nothing at all when the prompt is dismissed", async () => {
      const src = sourceWithPost("ambiguous");
      (window as unknown as { prompt: () => string | null }).prompt = jest.fn(() => null);
      await renderWithHub(<MilestonesSection />, { kind: "podcast", source: src });
      const button = await screen.findByRole("button", { name: "Mark posted" });
      // The toast spy is shared across this file's tests, so only what happens
      // after the click is under test here.
      mockToast.error.mockClear();

      fireEvent.click(button);
      await waitFor(() => expect(src.markPosted).not.toHaveBeenCalled());
      // Nothing happened, so nothing is said: a dismissed prompt is not a failure.
      expect(mockToast.error).not.toHaveBeenCalled();
    });

    /**
     * A `failed` post definitely did not go out, so pointing it at a tweet would
     * attribute somebody else's post to it. It can still be SENT AGAIN.
     */
    it("offers a retry on a failed post, and no way to mark it posted", async () => {
      const src = sourceWithPost("failed");
      await renderWithHub(<MilestonesSection />, { kind: "podcast", source: src });

      fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
      await waitFor(() => expect(src.retryPost).toHaveBeenCalledWith(expect.anything(), "p1"));
      expect(screen.queryByRole("button", { name: "Mark posted" })).not.toBeInTheDocument();
      await waitFor(() =>
        expect(mockToast.mock.calls.flat()).toContain("Queued a new post. The failed one stays on the record."),
      );
    });

    it("shows the poster's refusal rather than a generic failure", async () => {
      const src = {
        ...sourceWithPost("failed"),
        retryPost: jest.fn(async () => { throw new Error("The poster will retry this one itself. Wait for it to settle."); }),
      };
      await renderWithHub(<MilestonesSection />, { kind: "podcast", source: src });
      fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
      await waitFor(() =>
        expect(mockToast.error).toHaveBeenCalledWith("The poster will retry this one itself. Wait for it to settle."),
      );
    });

    it("a sent post offers neither", async () => {
      const src = sourceWithPost("sent", { tweetUrl: "https://x.com/i/web/status/1" });
      await renderWithHub(<MilestonesSection />, { kind: "podcast", source: src });
      await screen.findByText("Sent");
      expect(screen.queryByRole("button", { name: "Mark posted" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    });

    /**
     * A podcast page's history is show-WIDE: it carries the pair-typed rows too,
     * so a row that does not name its rule leaves a reader unable to tell a show
     * milestone from a guest's.
     */
    it("names the rule each history row came from", async () => {
      const src = sourceWithPost("sent");
      await renderWithHub(<MilestonesSection />, { kind: "podcast", source: src });
      await screen.findByText("Sent");
      expect(screen.getByText("Votes across nominations", { selector: "span" })).toBeInTheDocument();
    });
  });
});
