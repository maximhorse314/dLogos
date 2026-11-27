import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PledgeSwitchesPane } from "@/components/admin/pledges/PledgeSwitchesPane";
import { createMockHubDataSource } from "@/components/admin/hub/data/mock";
import { HUB_FIXTURES, fixtureFor } from "@/components/admin/hub/data/fixtures";
import type { HubSearchSource } from "@/components/admin/hub/types";
import type { PledgeSwitchList } from "@/lib/pledging/pledgeSwitch";

const nomination = fixtureFor("nomination").entity;
const podcast = fixtureFor("podcast").entity;

const LIST: PledgeSwitchList = {
  shows: [{ podcast_id: podcast.podcast!.id, name: podcast.podcast!.name, slug: podcast.podcast!.slug, image_url: null }],
  nominations: [
    {
      podcast_id: nomination.podcast!.id,
      podcast_name: nomination.podcast!.name,
      podcast_slug: nomination.podcast!.slug,
      podcast_image_url: null,
      nominee_profile_id: nomination.speaker!.id,
      nominee_name: nomination.speaker!.name,
      nominee_slug: nomination.speaker!.slug,
      nominee_image_url: null,
      override: true,
      show_pledge_enabled: false,
      effective: true,
    },
  ],
  truncated: false,
};

const noSearch: HubSearchSource = { search: async () => [] } as unknown as HubSearchSource;

function renderPane(loadList = jest.fn(async () => LIST)) {
  const source = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <PledgeSwitchesPane source={source} searchSource={noSearch} loadList={loadList} />
    </QueryClientProvider>,
  );
  return { source, loadList };
}

describe("PledgeSwitchesPane", () => {
  it("lists shows with pledging on and nominations that override their show", async () => {
    renderPane();
    const shows = await screen.findByRole("region", { name: "Shows with pledging on" });
    expect(within(shows).getByText(podcast.podcast!.name)).toBeInTheDocument();
    const nominations = screen.getByRole("region", { name: "Nominations with their own setting" });
    expect(within(nominations).getByText("On here, show off")).toBeInTheDocument();
  });

  it("sets a nomination's own setting through the hub's writer, then reloads the list", async () => {
    const { source, loadList } = renderPane();
    const save = jest.spyOn(source, "saveNominationPledgeOverride");
    const nominations = await screen.findByRole("region", { name: "Nominations with their own setting" });
    fireEvent.click(within(nominations).getByRole("button", { name: "Change" }));

    fireEvent.click(await screen.findByRole("button", { name: "Off" }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith(expect.objectContaining({ kind: "nomination", key: nomination.key }), false),
    );
    expect(await screen.findByText(/Off for this nomination/)).toBeInTheDocument();
    await waitFor(() => expect(loadList).toHaveBeenCalledTimes(2));
  });

  it("sets a show's switch through the same Page Layout writer the hub uses", async () => {
    const { source } = renderPane();
    const save = jest.spyOn(source, "savePledgeEnabled");
    const shows = await screen.findByRole("region", { name: "Shows with pledging on" });
    fireEvent.click(within(shows).getByRole("button", { name: "Change" }));

    fireEvent.click(await screen.findByRole("button", { name: "Turn pledging on" }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith(expect.objectContaining({ kind: "podcast", key: podcast.key }), true),
    );
    expect(await screen.findByText(/On for every nomination on this show/)).toBeInTheDocument();
  });

  it("says so when there is nothing to list", async () => {
    renderPane(jest.fn(async () => ({ shows: [], nominations: [], truncated: false })));
    expect(await screen.findByText("No show has pledging on.")).toBeInTheDocument();
    expect(screen.getByText("No nomination overrides its show.")).toBeInTheDocument();
  });
});
