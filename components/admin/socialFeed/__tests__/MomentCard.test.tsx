// ⚠️ DEPRECATED — slated for retirement. Superseded by the new seeding flow in
// components/admin/manage/ (SeedingModal + reviews). Do NOT extend this file.
// Safe to delete once a check confirms no remaining imports/call sites reference
// it. Tracked in docs/archive/legacy/tech-debt-2026-02-23-audit.md → "Legacy seeding UI retirement".

import { render, screen, fireEvent } from "@testing-library/react";
import { MomentCard } from "../MomentCard";
import type { SocialMoment } from "@/interfaces/campaignSocialFeed";

const moment: SocialMoment = {
  momentType: "comment", momentKey: "comment:c1", source: "auto", status: "new",
  occurredAt: "2026-05-01T00:00:00Z", title: "Jane commented", summary: "We need this convo!",
  payload: { comment: "We need this convo!" }, overlayId: null, draftText: null,
  cardTemplateId: null, cardProps: null, sharedAt: null,
};

describe("MomentCard", () => {
  it("renders title + summary and fires onDraft", () => {
    const onDraft = jest.fn();
    render(<MomentCard moment={moment} onDraft={onDraft} onMarkShared={jest.fn()} onDismiss={jest.fn()} />);
    expect(screen.getByText("Jane commented")).toBeInTheDocument();
    expect(screen.getByText(/We need this convo!/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /draft post/i }));
    expect(onDraft).toHaveBeenCalledWith(moment);
  });

  it("shows a Shared badge when status is shared", () => {
    render(<MomentCard moment={{ ...moment, status: "shared" }} onDraft={jest.fn()} onMarkShared={jest.fn()} onDismiss={jest.fn()} />);
    expect(screen.getByText("Shared")).toBeInTheDocument(); // the badge (exact), not the "Mark shared" button
  });
});