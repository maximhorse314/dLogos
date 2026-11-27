import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HubDataSourceProvider } from "../../HubDataSourceContext";
import { ToolsSection } from "../ToolsSection";
import type { HubDataSource, HubEntity, HubViewer, SpinRound } from "../../types";

const entity: HubEntity = {
  kind: "podcast",
  key: "p1",
  name: "JRE",
  href: "https://dlogos.xyz/podcasts/jre",
  podcast: { id: "p1", slug: "jre", name: "JRE", imageUrl: null },
};

function setup(spinRound: jest.Mock, viewer: HubViewer = "admin") {
  const source = { spinRound, tools: () => ({ tools: [], open: () => {} }), sourceLabel: null } as unknown as HubDataSource;
  render(
    <HubDataSourceProvider source={source} entity={entity} viewer={viewer}>
      <ToolsSection />
    </HubDataSourceProvider>
  );
}

const ok = (lanes: string[], added: number, storedTotal = 200): SpinRound =>
  ({ lanes: lanes.map((lane) => ({ lane, added, dropped: 1, error: null, message: "ok" })), added: added * lanes.length, storedTotal }) as SpinRound;

describe("Tools → Spin pairings", () => {
  it("is for dLogos admins only", () => {
    setup(jest.fn(), "manager");
    expect(screen.queryByTestId("hub-spin-pairings")).not.toBeInTheDocument();
  });

  it("starts empty, runs three-lane rounds until about a hundred land, then offers more", async () => {
    const spinRound = jest.fn(async (lanes: string[]) => ok(lanes, 12));
    setup(spinRound);
    expect(screen.getByText(/Nothing added yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    expect(await screen.findByRole("button", { name: "Generate more" })).toBeInTheDocument();
    // 36 a round: three rounds pass 100.
    expect(spinRound).toHaveBeenCalledTimes(3);
    for (const [lanes] of spinRound.mock.calls) expect(new Set(lanes).size).toBe(3);
    expect(screen.getByText("108 added, 200 generated so far.")).toBeInTheDocument();
    expect(screen.queryByText(/Nothing added yet/)).not.toBeInTheDocument();
  });

  it("says why a round could not run and offers to try again", async () => {
    setup(jest.fn(async () => Promise.reject(new Error("This account is not an admin. Sign in with a dLogos address."))));
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This account is not an admin.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("stops every lane when the research account is out of credit", async () => {
    const spinRound = jest.fn(async (lanes: string[]) => ({
      lanes: lanes.map((lane, i) =>
        i === 0
          ? { lane, added: 0, dropped: 0, error: "out_of_credit", message: "Generation is paused: the research account is out of credit." }
          : { lane, added: 2, dropped: 0, error: null, message: "ok" }
      ),
      added: 4,
      storedTotal: 50,
    }));
    setup(spinRound);
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("out of credit");
    expect(spinRound).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText("+2")).toHaveLength(2);
  });

  it("can be stopped after the round in flight", async () => {
    let finish: (r: SpinRound) => void = () => {};
    const spinRound = jest.fn((lanes: string[]) => new Promise<SpinRound>((resolve) => (finish = () => resolve(ok(lanes, 1)))));
    setup(spinRound);
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    expect(await screen.findAllByText("Researching")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Stop after this round" }));
    expect(screen.getByRole("button", { name: "Stopping after this round" })).toBeDisabled();
    finish(ok([], 0));
    await waitFor(() => expect(screen.getByRole("button", { name: "Generate more" })).toBeInTheDocument());
    expect(spinRound).toHaveBeenCalledTimes(1);
  });
});
