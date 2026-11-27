import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

jest.mock("@/utils/clipboard", () => ({ copyText: jest.fn(async () => true) }));
import { copyText } from "@/utils/clipboard";
import { OutreachBar } from "../OutreachBar";

const props = {
  handle: "@noraquinn",
  inviteUrl: "https://dlogos.xyz/c/noraquinn?claim&nom=lex-fridman-podcast/sam-altman-d3a002",
  previewHref: "/c/noraquinn?claim&nom=lex-fridman-podcast/sam-altman-d3a002&preview=champion",
  replyDraft: "@noraquinn you asked for Sam Altman on Lex Fridman Podcast. It has your name on it: https://dlogos.xyz/c/noraquinn",
  hasPost: true,
};

beforeEach(() => jest.clearAllMocks());

describe("OutreachBar", () => {
  it("copies the reply to post and the link to send", async () => {
    render(<OutreachBar {...props} />);
    expect(screen.getByText(props.replyDraft)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Copy reply" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Reply copied" })).toBeInTheDocument());
    expect(copyText).toHaveBeenLastCalledWith(props.replyDraft);
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Link copied" })).toBeInTheDocument());
    expect(copyText).toHaveBeenLastCalledWith(props.inviteUrl);
  });

  it("links to the preview of what they see after championing", () => {
    render(<OutreachBar {...props} />);
    expect(screen.getByRole("link", { name: "See what @noraquinn sees after championing it" })).toHaveAttribute("href", props.previewHref);
  });

  it("says how to add their post only when the card has none", () => {
    const { rerender } = render(<OutreachBar {...props} />);
    expect(screen.getByText("Reply under @noraquinn's post with:")).toBeInTheDocument();
    expect(screen.queryByText(/Add &post=/)).toBeNull();
    rerender(<OutreachBar {...props} hasPost={false} />);
    expect(screen.getByText("Reply to @noraquinn on X with:")).toBeInTheDocument();
    expect(screen.getByText(/Add &post= and a link to their post on X/)).toBeInTheDocument();
  });

  it("says so when the browser blocks copying, instead of claiming it copied", async () => {
    (copyText as jest.Mock).mockResolvedValueOnce(false);
    render(<OutreachBar {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy reply" }));
    expect(await screen.findByText("Copying was blocked. Select the text above instead.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy reply" })).toBeInTheDocument();
  });
});
