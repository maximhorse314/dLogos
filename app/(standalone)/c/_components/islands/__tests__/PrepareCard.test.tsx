import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const refresh = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
jest.mock("@/app/_shared/lib/fanAccessToken", () => ({ fanAccessToken: async () => "token-admin" }));
const invite = jest.fn();
jest.mock("@/app/_shared/admin/catalystActions", () => ({ inviteCatalystAction: (...args: unknown[]) => invite(...args) }));
import { PrepareCard, type PrepareCardProps } from "../PrepareCard";

const props = (over: Partial<PrepareCardProps> = {}): PrepareCardProps => ({
  handle: "@newperson",
  podcastId: "pod-lex",
  nomineeProfileId: "nom-sa",
  pairing: "Sam Altman on Lex Fridman Podcast",
  postUrl: null,
  ...over,
});

const ok = { success: true, data: { catalystId: "cat-9", created: true } };
const refusal = (message: string) => ({ success: false, error: "x_unavailable", message });
const bodyOf = (call: number) => invite.mock.calls[call][1];

beforeEach(() => jest.clearAllMocks());

describe("PrepareCard", () => {
  it("makes the swapped-in person's invite on the link's nomination, then reloads into their card", async () => {
    invite.mockResolvedValue(ok);
    render(<PrepareCard {...props()} />);
    expect(screen.getByRole("heading", { name: "Making @newperson's card" })).toBeInTheDocument();
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    // The admin's own token; the action captures the invite on the server, from "link".
    expect(invite.mock.calls[0][0]).toBe("token-admin");
    expect(bodyOf(0)).toEqual({ podcast_id: "pod-lex", nominee_profile_id: "nom-sa", handle: "@newperson" });
    expect(invite.mock.calls[0][2]).toBe("link");
  });

  it("sends the post the link carries, so the card quotes it", async () => {
    invite.mockResolvedValue(ok);
    render(<PrepareCard {...props({ postUrl: "https://x.com/newperson/status/1" })} />);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(bodyOf(0)).toMatchObject({ handle: "@newperson", post_url: "https://x.com/newperson/status/1" });
  });

  it("when the X lookup fails, makes the card from a link to their post instead", async () => {
    // A handle alone needs Apify; their post does not (X's post data names them and carries their photo).
    invite.mockResolvedValueOnce(refusal("We couldn't look up @newperson on X just now.")).mockResolvedValueOnce(ok);
    render(<PrepareCard {...props()} />);
    expect(await screen.findByText("We couldn't look up @newperson on X just now.")).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();

    const use = screen.getByRole("button", { name: "Use this post" });
    expect(use).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Link to their post on X"), { target: { value: " https://x.com/newperson/status/7 " } });
    fireEvent.click(use);

    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(bodyOf(1)).toMatchObject({ handle: "@newperson", post_url: "https://x.com/newperson/status/7" });
  });

  it("offers the way back when the card exists and only the post could not be added", async () => {
    invite.mockResolvedValue(refusal("We couldn't read that post."));
    render(<PrepareCard {...props({ postUrl: "https://x.com/newperson/status/1", cardHref: "/c/newperson?claim&nom=a/b" })} />);
    expect(await screen.findByRole("link", { name: "Back to @newperson's card" })).toHaveAttribute("href", "/c/newperson?claim&nom=a/b");
  });
});
