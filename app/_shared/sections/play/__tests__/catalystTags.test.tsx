import React from "react";
import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { TagCatalyst } from "@/lib/nominate/liveData";
import { offeredCatalysts, spinCatalystPair, taggedCatalystIds } from "@/lib/spin/catalystTags";
import { CatalystTagChips, CatalystTagHint, useSpinCatalysts } from "../spin/SpinCatalystTags";
import { CATALYST_TAG_HINT } from "@/app/_shared/share/CatalystTagRow";
import { CATALYST_TAGS_SHOWN } from "@/constants/catalystResearch";
import type { SpinLanding } from "@/lib/spin/types";
import { loadPairCatalysts } from "../actions";

// The sheet's first read is the play section's Server Action; research and its polling stay the shared hook's.
jest.mock("../actions", () => ({ loadPairCatalysts: jest.fn() }));
const loadCatalystsAction = loadPairCatalysts as jest.Mock;
const requestResearch = jest.fn();
const pollCatalysts = jest.fn();
jest.mock("@/app/_shared/share/catalystActions", () => ({
  requestCatalystResearchAction: (...a: unknown[]) => requestResearch(...a),
  loadPairCatalystsAction: (...a: unknown[]) => pollCatalysts(...a),
}));

const landing = (over: { slug?: string | null; handle?: string | null; podcastId?: string | null } = {}): SpinLanding =>
  ({
    id: "l1",
    card: { existing: { votes: 12, href: "/podcasts/jre/guests/saylor" } },
    speaker: {
      key: "saylor",
      name: "Michael Saylor",
      dlogosSlug: "slug" in over ? over.slug : "michael-saylor-62a357",
      xHandle: "handle" in over ? over.handle : "saylor",
    },
    show: { key: "jre", name: "JRE", dlogosId: "podcastId" in over ? over.podcastId : "pod-1", dlogosSlug: "jre" },
  }) as unknown as SpinLanding;

const catalyst = (id: string, handle: string): TagCatalyst => ({
  id,
  name: id,
  handle,
  imageUrl: "",
  bio: "",
  followers: null,
  descriptor: "",
  reason: "",
  profileSlug: id,
});

describe("spinCatalystPair", () => {
  it("names the nomination by its podcast id and the guest's profile slug", () => {
    expect(spinCatalystPair(landing(), true)).toEqual({ podcastId: "pod-1", nominee: "michael-saylor-62a357" });
  });

  // A pairing nobody has voted on is not a nomination: nothing to read, nothing to research.
  it("is null for a pairing that is not a live nomination, one missing its ids, or a guest with no profile slug", () => {
    expect(spinCatalystPair(landing(), false)).toBeNull();
    expect(spinCatalystPair(landing({ podcastId: null }), true)).toBeNull();
    expect(spinCatalystPair(landing({ slug: null, handle: "@saylor" }), true)).toBeNull();
  });
});

describe("offeredCatalysts", () => {
  // The guest, the show and the host already have their own chips; one person, one chip.
  it("drops anyone already offered as the guest, show or host, ignoring case and @", () => {
    const out = offeredCatalysts([catalyst("a", "Saylor"), catalyst("b", "lopp"), catalyst("c", "joerogan")], ["saylor", "@JoeRogan"]);
    expect(out.map((c) => c.handle)).toEqual(["lopp"]);
  });
});

describe("offeredCatalysts cap", () => {
  it("offers at most the shown cap, counted after the pair's own handles are dropped", () => {
    const many = [catalyst("s", "saylor"), ...Array.from({ length: CATALYST_TAGS_SHOWN + 1 }, (_, i) => catalyst(`c${i}`, `h${i}`))];
    const out = offeredCatalysts(many, ["saylor"]);
    expect(out).toHaveLength(CATALYST_TAGS_SHOWN);
    expect(out[0].handle).toBe("h0");
  });
});

describe("taggedCatalystIds", () => {
  it("reads which catalysts are tagged from the words of the post", () => {
    const ids = taggedCatalystIds("Get him on.\n\n@saylor @lopp\nPowered by @dlogosxyz", [catalyst("a", "lopp"), catalyst("b", "naval")]);
    expect(Array.from(ids)).toEqual(["a"]);
  });
});

function mockApi(catalysts: TagCatalyst[]) {
  loadCatalystsAction.mockReset();
  loadCatalystsAction.mockResolvedValue({ success: true, data: catalysts });
  requestResearch.mockReset();
  requestResearch.mockResolvedValue({ success: true, data: { status: "ready" }, error: null });
  pollCatalysts.mockReset();
}

describe("useSpinCatalysts", () => {
  it("asks for research once and reads the nomination's catalysts, minus the pair's own handles", async () => {
    mockApi([catalyst("Lopp", "lopp"), catalyst("Saylor", "saylor")]);
    const { result } = renderHook(() => useSpinCatalysts(landing(), true));
    await waitFor(() => expect(result.current.catalysts.map((c) => c.handle)).toEqual(["lopp"]));
    expect(requestResearch).toHaveBeenCalledTimes(1);
    expect(requestResearch).toHaveBeenCalledWith({ podcastId: "pod-1", nominee: "michael-saylor-62a357" });
    expect(pollCatalysts).not.toHaveBeenCalled();
    expect(loadCatalystsAction).toHaveBeenCalledWith({ podcast: "jre", guest: "michael-saylor-62a357" });
  });

  it("never calls the server for a pairing that is not a nomination", () => {
    mockApi([]);
    renderHook(() => useSpinCatalysts(landing(), false));
    expect(requestResearch).not.toHaveBeenCalled();
    expect(loadCatalystsAction).not.toHaveBeenCalled();
  });
});

const chip = (on: boolean) => (on ? "chip chip-on" : "chip");

describe("CatalystTagChips", () => {
  it("renders each catalyst as one more chip of the sheet's own Tag row", () => {
    render(
      <div data-testid="row">
        <CatalystTagChips catalysts={[catalyst("Jameson Lopp", "lopp")]} researching={false} message="" onMessage={() => {}} chipClassName={chip} ghostClassName="ghost" />
      </div>,
    );
    const btn = screen.getByRole("button", { name: "Tag Jameson Lopp" });
    expect(btn).toHaveClass("chip");
    expect(btn).toHaveTextContent("@lopp");
    // No row, label or wrapper of its own: the chips sit directly in the sheet's row.
    expect(btn.parentElement).toBe(screen.getByTestId("row"));
  });

  it("tags and untags a catalyst in the post itself", () => {
    let message = "Get him on.\n\nPowered by @dlogosxyz";
    const onMessage = jest.fn((next: (m: string) => string) => {
      message = next(message);
    });
    const props = { catalysts: [catalyst("Jameson Lopp", "lopp")], researching: false, onMessage, chipClassName: chip, ghostClassName: "ghost" };
    const { rerender } = render(<CatalystTagChips {...props} message={message} />);
    fireEvent.click(screen.getByRole("button", { name: "Tag Jameson Lopp" }));
    expect(message).toContain("@lopp");
    rerender(<CatalystTagChips {...props} message={message} />);
    const on = screen.getByRole("button", { name: "Remove Jameson Lopp" });
    expect(on).toHaveAttribute("aria-pressed", "true");
    expect(on).toHaveClass("chip-on");
    fireEvent.click(on);
    expect(message).not.toContain("@lopp");
  });

  it("still opens the profile card, carrying its own colours", () => {
    render(<CatalystTagChips catalysts={[{ ...catalyst("Jameson Lopp", "lopp"), reason: "Bitcoin security voice." }]} researching={false} message="" onMessage={() => {}} chipClassName={chip} ghostClassName="ghost" />);
    fireEvent.focus(screen.getByRole("button", { name: "Tag Jameson Lopp" }));
    const reason = screen.getByText("Bitcoin security voice.");
    expect(reason.closest(".catalystCard")).toHaveClass("catalystCardTokens");
  });

  it("holds the row's space with placeholder chips while research runs", () => {
    render(<CatalystTagChips catalysts={[]} researching message="" onMessage={() => {}} chipClassName={chip} ghostClassName="ghost" />);
    expect(document.querySelectorAll(".ghost")).toHaveLength(3);
    expect(screen.getByText("Finding people you could tag")).toBeInTheDocument();
  });

  it("renders nothing with no catalysts and no research running", () => {
    const { container } = render(<CatalystTagChips catalysts={[]} researching={false} message="" onMessage={() => {}} chipClassName={chip} ghostClassName="ghost" />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("CatalystTagHint", () => {
  it("shows the line only when there are catalysts to tag or on the way", () => {
    const { rerender, container } = render(<CatalystTagHint show className="hint" />);
    expect(screen.getByText(CATALYST_TAG_HINT)).toHaveClass("hint");
    rerender(<CatalystTagHint show={false} className="hint" />);
    expect(container).toBeEmptyDOMElement();
  });
});
