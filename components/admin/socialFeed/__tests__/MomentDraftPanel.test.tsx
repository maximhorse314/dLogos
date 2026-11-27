import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MomentDraftPanel } from "../MomentDraftPanel";
import type { SocialMoment } from "@/interfaces/campaignSocialFeed";
import type { CandidateData } from "@/lib/share-templates/shared/types";

jest.mock("@/components/admin/hub/CandidateCanvas", () => ({
  CandidateCanvas: ({ item, theme }: { item: { kind: string }; theme: string }) => (
    <div data-testid="card" data-kind={item.kind} data-theme={theme} />
  ),
  UnavailableFrame: ({ kind, reason }: { kind: string; reason: string }) => (
    <div data-testid="withheld" data-kind={kind}>
      {reason}
    </div>
  ),
}));

const pair = { guest: { name: "Michael Saylor", imageUrl: null }, podcast: { name: "The Joe Rogan Experience", imageUrl: null } };
const CARDS: CandidateData[] = [
  { kind: "nomination-milestone", data: { ...pair, votes: 1200 } },
  { kind: "nomination-default", data: { ...pair, votes: 1200 } },
  { kind: "nomination-invitation", data: pair },
];

const moment: SocialMoment = {
  momentType: "milestone", momentKey: "milestone:1000", source: "auto", status: "new",
  occurredAt: "2026-05-01T00:00:00Z", title: "1000 votes reached", summary: null,
  payload: { threshold: 1000, current_count: 1200 }, overlayId: null, draftText: null,
  cardTemplateId: null, cardProps: null, sharedAt: null,
};

function respond(cards: CandidateData[] = CARDS) {
  global.fetch = jest.fn(() =>
    Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, data: { text: "1000 votes!", hashtags: ["#dLogos"], cards } }) })
  ) as unknown as typeof fetch;
}

beforeEach(() => respond());

describe("MomentDraftPanel", () => {
  it("loads AI copy into the textarea and draws the moment's own card", async () => {
    render(<MomentDraftPanel moment={moment} podcastSlug="jre" xHandle="saylor" token="tok" onSave={jest.fn()} onShared={jest.fn()} />);
    await waitFor(() => expect((screen.getByLabelText(/post copy/i) as HTMLTextAreaElement).value).toContain("1000 votes!"));
    expect(screen.getByTestId("card")).toHaveAttribute("data-kind", "nomination-milestone");
    expect(screen.getByTestId("card")).toHaveAttribute("data-theme", "light");
  });

  it("persists the draft text and the chosen card (never an HTML template id) on copy", async () => {
    const writeText = jest.fn();
    Object.assign(navigator, { clipboard: { writeText } });
    const onSave = jest.fn();
    render(<MomentDraftPanel moment={moment} podcastSlug="jre" xHandle="saylor" token="tok" onSave={onSave} onShared={jest.fn()} />);
    await screen.findByTestId("card");
    fireEvent.click(screen.getByRole("button", { name: "dark" }));
    fireEvent.click(screen.getByRole("button", { name: /copy text/i }));
    expect(writeText).toHaveBeenCalled();
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ cardTemplateId: null, cardProps: { candidateKind: "nomination-milestone", theme: "dark" } })
      )
    );
  });

  it("reopens a saved draft on the card and theme it was saved with", async () => {
    const saved = { ...moment, cardProps: { candidateKind: "nomination-invitation", theme: "dark" } };
    render(<MomentDraftPanel moment={saved} podcastSlug="jre" xHandle="saylor" token="tok" onSave={jest.fn()} />);
    const card = await screen.findByTestId("card");
    expect(card).toHaveAttribute("data-kind", "nomination-invitation");
    expect(card).toHaveAttribute("data-theme", "dark");
  });

  it("ignores an old HTML-template draft and falls back to the moment's card", async () => {
    const legacy = { ...moment, cardTemplateId: "t1", cardProps: { count: "1000", guestName: "Michael Saylor" } };
    render(<MomentDraftPanel moment={legacy} podcastSlug="jre" xHandle="saylor" token="tok" onSave={jest.fn()} />);
    expect(await screen.findByTestId("card")).toHaveAttribute("data-kind", "nomination-milestone");
  });

  it("shows a card whose fact is missing as withheld with its reason", async () => {
    respond([{ kind: "nomination-voices", data: { ...pair, quotes: [] } }]);
    render(<MomentDraftPanel moment={{ ...moment, momentType: "comment" }} podcastSlug="jre" xHandle="saylor" token="tok" />);
    expect(await screen.findByTestId("withheld")).toHaveAttribute("data-kind", "nomination-voices");
    expect(screen.queryByTestId("card")).not.toBeInTheDocument();
  });
});
