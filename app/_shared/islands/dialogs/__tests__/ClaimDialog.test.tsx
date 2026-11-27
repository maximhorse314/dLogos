import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ClaimDialog, type ClaimPodcast } from "../ClaimDialog";
import { CLAIM_COPY } from "@/lib/podcasters/data";

/**
 * The App Router claim dialog keeps the Pages `ClaimModal`'s contract
 * (`components/podcasters-delphi/__tests__/ClaimModal.test.tsx`): the lead,
 * the mount-dependent link, the claim analytics surface, the Cal theme — plus
 * the fan-activity row it reads through a Server Action. The claim inquiry is a
 * Server Action captured on the server, so the test checks what it is sent.
 */

const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const capture = jest.fn();
jest.mock("@/utils/analytics", () => ({
  captureEvent: (...args: unknown[]) => capture(...args),
}));
jest.mock("@/components/ui/use-toast", () => ({ toast: jest.fn() }));
const sendClaimInquiry = jest.fn();
const loadClaimActivity = jest.fn();
jest.mock("../claimActions", () => ({
  sendClaimInquiry: (...args: unknown[]) => sendClaimInquiry(...args),
  loadClaimActivity: (...args: unknown[]) => loadClaimActivity(...args),
}));
jest.mock("@/app/(app)/_components/shell/islands/LazyToaster", () => ({ LazyToaster: () => null }));
jest.mock("@/app/_shared/sections/nominationCard/Marks", () => ({
  PersonMark: ({ name }: { name: string }) => <span>{name}</span>,
  ShowMark: ({ name }: { name: string }) => <span>{name}</span>,
}));

const podcast: ClaimPodcast = {
  id: "pod-1",
  name: "Dwarkesh Podcast",
  slug: "dwarkesh-podcast-9e1ec162",
  image_url: undefined,
};

/** Renders and lets the fan-activity read settle, so its state update lands inside act. */
async function renderDialog(props: Partial<React.ComponentProps<typeof ClaimDialog>> = {}) {
  const view = render(<ClaimDialog podcast={podcast} onClose={jest.fn()} {...props} />);
  await act(async () => {});
  return view;
}

beforeEach(() => {
  capture.mockClear();
  push.mockClear();
  sendClaimInquiry.mockReset().mockResolvedValue({ success: true, data: { kind: "podcast_claim" }, message: "We will be in touch." });
  loadClaimActivity.mockReset().mockResolvedValue({ success: true, data: { votes: 1234, nominations: 3, statements: 0, questions: 7 }, message: "" });
});

describe("ClaimDialog mount location", () => {
  it("leads with why to claim, before anything is asked", async () => {
    await renderDialog();
    const lead = screen.getByText(CLAIM_COPY.why);
    expect(lead.parentElement!.firstElementChild).toBe(lead);
  });

  it("on /for-hosts it offers the show's page, through the route helper", async () => {
    const onClose = jest.fn();
    await renderDialog({ onClose });
    fireEvent.click(screen.getByText("View your podcast page"));
    expect(onClose).toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/podcasts/dwarkesh-podcast-9e1ec162");
  });

  it("on the podcast page itself it does not link to the page the host is already on", async () => {
    await renderDialog({ mountedOn: "podcast_page" });
    expect(screen.queryByText("View your podcast page")).toBeNull();
  });

  it("stamps the claim inquiry with where it was sent from", async () => {
    await renderDialog({ mountedOn: "podcast_page" });
    fireEvent.change(screen.getByLabelText("Your email address"), { target: { value: "host@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(sendClaimInquiry).toHaveBeenCalledWith(expect.objectContaining({ email: "host@example.com", surface: "podcast_page_banner" })),
    );
    expect(await screen.findByText("We will be in touch.")).toBeInTheDocument();
  });

  it("keeps the /for-hosts series intact: default surface is claim_modal", async () => {
    await renderDialog();
    fireEvent.change(screen.getByLabelText("Your email address"), { target: { value: "host@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(sendClaimInquiry).toHaveBeenCalledWith(expect.objectContaining({ surface: "claim_modal" })));
  });
});

describe("ClaimDialog fan activity", () => {
  it("shows the non-zero counts only", async () => {
    await renderDialog();
    expect(await screen.findByText("1,234")).toBeInTheDocument();
    expect(screen.getByText("fan votes")).toBeInTheDocument();
    expect(screen.getByText("7")).toBeInTheDocument();
    expect(screen.queryByText("topic suggestions")).toBeNull();
  });
});

describe("ClaimDialog Cal embed theme", () => {
  afterEach(() => document.documentElement.classList.remove("dark"));

  it("tells Cal to render light on a light page", async () => {
    await renderDialog();
    const frame = screen.getByTitle(/Book a call with/) as HTMLIFrameElement;
    expect(frame.src).toContain("theme=light");
  });

  it("tells Cal to render dark when the page is dark (the iframe cannot read our tokens)", async () => {
    document.documentElement.classList.add("dark");
    await renderDialog();
    const frame = screen.getByTitle(/Book a call with/) as HTMLIFrameElement;
    expect(frame.src).toContain("theme=dark");
  });
});
