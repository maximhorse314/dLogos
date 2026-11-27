// components/admin/hub/__tests__/ComposerSection.test.tsx
import React from "react";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithHub } from "./testUtils";
import { ComposerSection } from "@/components/admin/hub/sections/ComposerSection";
import { createMockHubDataSource } from "@/components/admin/hub/data/mock";
import { HUB_FIXTURES } from "@/components/admin/hub/data/fixtures";
import { useHubDraft } from "@/components/admin/hub/HubDraftContext";

// jest.mock factories cannot reference an out-of-scope const without hitting the
// TDZ (the mock call is hoisted above this file's own declarations) -- build the
// mock inline, exactly like ShareCardsSection.test.tsx / MilestonesSection.test.tsx,
// then grab a handle to it via requireMock for the assertions below.
jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));
const { toast: mockToast } = jest.requireMock("sonner");

/** The composer with a card already attached, the way Share Cards hands one over. */
function AttachedComposer() {
  const draft = useHubDraft();
  React.useEffect(() => {
    draft.attachCard("blob:http://localhost/card-1", "Default");
    // Once: attachCard changes the context value, so depending on `draft` would
    // re-attach forever.
     
  }, []);
  return <ComposerSection onGoToSection={() => {}} />;
}

describe("ComposerSection", () => {
  it("counts every URL as 23 and disables Post over the limit", async () => {
    await renderWithHub(<ComposerSection onGoToSection={() => {}} />);
    const ta = await screen.findByPlaceholderText(/What should @dlogosxyz say/);
    fireEvent.change(ta, { target: { value: "see https://dlogos.xyz/podcasts/the-joe-rogan-experience-684639a4/guests/michael-saylor-cedb7d" } });
    expect(screen.getByText("27 of 280")).toBeInTheDocument();
    fireEvent.change(ta, { target: { value: "x".repeat(281) } });
    expect(screen.getByText("281 of 280")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Post" })).toBeDisabled();
  });

  it("posting records a mock row and says nothing was posted", async () => {
    await renderWithHub(<ComposerSection onGoToSection={() => {}} />);
    const ta = await screen.findByPlaceholderText(/What should @dlogosxyz say/);
    fireEvent.change(ta, { target: { value: "Hello from the hub." } });
    fireEvent.click(screen.getByRole("button", { name: "Post" }));
    await waitFor(() => expect(mockToast.mock.calls.flat().join(" ")).toMatch(/nothing was posted/i));
    expect((ta as HTMLTextAreaElement).value).toBe("");
  });

  /**
   * The composer holds a blob URL whenever the card came from an auto render:
   * a handle into THIS tab's memory. Turning it into something X can fetch is
   * the live source's job, so what the composer owes is passing the card it has
   * rather than dropping it.
   */
  it("hands the attached card to the source with the post", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const post = jest.fn(async (_e: unknown, input: { text: string; cardUrl: string | null }) => ({
      post: {
        id: "pending:job-1", ruleKey: null, ruleLabel: null, content: input.text, cardUrl: input.cardUrl,
        postedAt: new Date().toISOString(), status: "posting" as const, tweetUrl: null, isTest: false,
        source: "manual" as const, postedBy: null,
      },
      message: "Queued.",
    }));
    const { source } = await renderWithHub(<AttachedComposer />, { source: { ...base, post } });
    expect(source).toBeTruthy();

    const ta = await screen.findByPlaceholderText(/What should @dlogosxyz say/);
    fireEvent.change(ta, { target: { value: "With a card." } });
    fireEvent.click(screen.getByRole("button", { name: "Post" }));

    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(post.mock.calls[0][1]).toMatchObject({ text: "With a card.", cardUrl: "blob:http://localhost/card-1", ruleKey: null });
    await waitFor(() => expect(mockToast.mock.calls.flat()).toContain("Queued."));
  });

  it("shows the source's own reject message rather than the generic failure", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const src = {
      ...base,
      post: async () => { throw new Error("Milestone posting arrives with the next release."); },
    };
    await renderWithHub(<ComposerSection onGoToSection={() => {}} />, { source: src });
    const ta = await screen.findByPlaceholderText(/What should @dlogosxyz say/);
    fireEvent.change(ta, { target: { value: "Hello from the hub." } });
    fireEvent.click(screen.getByRole("button", { name: "Post" }));
    await waitFor(() =>
      expect(mockToast.error).toHaveBeenCalledWith("Milestone posting arrives with the next release."),
    );
    // The draft SURVIVES a failed post: clearing it would lose text nothing sent.
    expect((ta as HTMLTextAreaElement).value).toBe("Hello from the hub.");
  });

  it("falls back to the generic failure when the rejection carries no message", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const src = { ...base, post: async () => { throw new Error(""); } };
    await renderWithHub(<ComposerSection onGoToSection={() => {}} />, { source: src });
    const ta = await screen.findByPlaceholderText(/What should @dlogosxyz say/);
    fireEvent.change(ta, { target: { value: "Hello from the hub." } });
    fireEvent.click(screen.getByRole("button", { name: "Post" }));
    await waitFor(() => expect(mockToast.error).toHaveBeenCalledWith("That did not go through. Try again."));
  });

  it("disables both post controls, with the reason on them, when posting is off", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const src = {
      ...base,
      milestones: async (e: Parameters<typeof base.milestones>[0]) => ({
        ...(await base.milestones(e)),
        config: { enabled: false, testMode: true },
      }),
    };
    await renderWithHub(<ComposerSection onGoToSection={() => {}} />, { source: src });
    const ta = await screen.findByPlaceholderText(/What should @dlogosxyz say/);
    fireEvent.change(ta, { target: { value: "Hello from the hub." } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Post" })).toBeDisabled());
    expect(screen.getByRole("button", { name: "Post test" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Post" }).getAttribute("title")).toMatch(/Posting is off/);
    expect(screen.getByText(/Posting is off/)).toBeInTheDocument();
  });

  it("Attach a card jumps to Share Cards", async () => {
    const go = jest.fn();
    await renderWithHub(<ComposerSection onGoToSection={go} />);
    fireEvent.click(await screen.findByRole("button", { name: "Attach a card" }));
    expect(go).toHaveBeenCalledWith("share");
  });
});
