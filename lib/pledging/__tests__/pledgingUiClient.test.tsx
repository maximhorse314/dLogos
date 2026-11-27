import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { render, screen } from "@testing-library/react";
import { PledgingUiHostProvider, usePledgingUiEnabled } from "@/lib/pledging/pledgingUi";

/**
 * The client half of pledgingUiSsrSeed.test.tsx: what the hook answers once the browser's
 * own hostname is readable. jsdom's is `localhost`, an always-on host.
 */

jest.mock("posthog-js/react", () => ({ useFeatureFlagEnabled: () => undefined }));

function PledgeSurface() {
  return usePledgingUiEnabled() ? <p>Back this conversation</p> : null;
}

describe("pledging UI in the browser", () => {
  it("hydrates the server's empty answer without a mismatch, then shows the surface", async () => {
    const tree = (
      <PledgingUiHostProvider hostname={null}>
        <PledgeSurface />
      </PledgingUiHostProvider>
    );
    const container = document.createElement("div");
    container.innerHTML = renderToString(tree);
    expect(container.innerHTML).toBe("");

    const onRecoverableError = jest.fn();
    await act(async () => {
      hydrateRoot(container, tree, { onRecoverableError });
    });

    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(container.textContent).toBe("Back this conversation");
  });

  it("answers from the browser's hostname when mounted without hydration", () => {
    render(<PledgeSurface />);
    expect(screen.getByText("Back this conversation")).toBeTruthy();
  });

  it("prefers the browser's hostname over a seeded one once mounted", () => {
    render(
      <PledgingUiHostProvider hostname="staging.example.com">
        <PledgeSurface />
      </PledgingUiHostProvider>
    );
    expect(screen.getByText("Back this conversation")).toBeTruthy();
  });
});
