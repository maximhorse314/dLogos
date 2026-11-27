import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ShareSocialButtons } from "@/components/engage/ShareSocialButtons";

const shareMock = jest.fn().mockResolvedValue(undefined);
jest.mock("@/hooks/useShare", () => ({
  useShare: () => ({ share: shareMock, copied: false, canNativeShare: false }),
}));

it("shares via the chokepoint and reports the platform when a button is clicked", async () => {
  const onShare = jest.fn();
  render(
    <ShareSocialButtons
      shareUrl="https://d.xyz/x"
      shareText="vote!"
      surface="page"
      target={{ kind: "guest", podcastId: "p1", nomineeXHandle: "@rh" }}
      onShare={onShare}
    />,
  );
  fireEvent.click(screen.getByLabelText("Share on X"));
  expect(shareMock).toHaveBeenCalledWith("x");
  await waitFor(() => expect(onShare).toHaveBeenCalledWith("x"));
});
