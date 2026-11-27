import {
  writeSeedingStatusToAirtable,
  writeGuestPageUrlToAirtable,
  writeNominationVoteFactsToAirtable,
} from "../campaigns/seeding/writeSeedingStatusToAirtable";
import type { AirtableDeps } from "../services/airtable";
import type { CampaignSeedingReport } from "../campaigns/seeding/runCampaignSeeding";

function fakeAirtable() {
  const request: jest.Mock = jest.fn(async () => ({ id: "rec1", fields: {} }));
  return { deps: { request } as unknown as AirtableDeps, request };
}

function reportWith(
  nominationDone: boolean,
  podcastDone: boolean,
  speakerDone: boolean,
): CampaignSeedingReport {
  const section = (done: boolean) => ({
    sectionId: "x",
    status: (done ? "seeded" : "failed") as "seeded" | "failed",
  });
  return {
    disabled: false,
    pages: [
      { page: "podcast", sections: [section(podcastDone)] },
      { page: "nomination", sections: [section(nominationDone)] },
      { page: "speaker", sections: [section(speakerDone)] },
    ],
  };
}

describe("writeSeedingStatusToAirtable", () => {
  it("writes true/false onto NOMINATIONS, PODCASTS, and CONTACTS per page's done-ness", async () => {
    const { deps, request } = fakeAirtable();
    await writeSeedingStatusToAirtable(
      deps,
      { nominationRecordId: "recNom1", guestRecordId: "recGuest1", podcastRecordId: "recPod1" },
      reportWith(true, false, true),
    );

    expect(request).toHaveBeenCalledTimes(3);
    const calls = request.mock.calls as [string, { method: string; body: unknown }][];
    const byPath = Object.fromEntries(calls.map(([path, init]) => [path, init]));

    expect(byPath["/NOMINATIONS/recNom1"]).toEqual({
      method: "PATCH",
      body: { fields: { "Page Seeding Status": true } },
    });
    expect(byPath["/PODCASTS/recPod1"]).toEqual({
      method: "PATCH",
      body: { fields: { "Page Seeded": false } },
    });
    expect(byPath["/CONTACTS/recGuest1"]).toEqual({
      method: "PATCH",
      body: { fields: { "Page Seeding Status": true } },
    });
  });

  // The dLogos URL is a VOTE fact and no longer rides along here — it has its own
  // writer, called before the mode branch so a vote-only run gets it too.
  it("never writes the dLogos URL — that's writeGuestPageUrlToAirtable's job now", async () => {
    const { deps, request } = fakeAirtable();
    await writeSeedingStatusToAirtable(
      deps,
      { nominationRecordId: "recNom1", guestRecordId: "recGuest1", podcastRecordId: "recPod1" },
      reportWith(true, true, true),
    );

    const calls = request.mock.calls as [string, { method: string; body: unknown }][];
    const byPath = Object.fromEntries(calls.map(([path, init]) => [path, init]));
    expect(byPath["/CONTACTS/recGuest1"]).toEqual({
      method: "PATCH",
      body: { fields: { "Page Seeding Status": true } },
    });
  });

  it("skips the podcast/guest write when the record id is missing (link field was empty)", async () => {
    const { deps, request } = fakeAirtable();
    await writeSeedingStatusToAirtable(deps, { nominationRecordId: "recNom1" }, reportWith(true, true, true));

    expect(request).toHaveBeenCalledTimes(1);
    expect((request.mock.calls[0] as [string, unknown])[0]).toBe("/NOMINATIONS/recNom1");
  });

  it("writes nothing when seeding was disabled (admin_management_disabled) — leaves existing values alone", async () => {
    const { deps, request } = fakeAirtable();
    await writeSeedingStatusToAirtable(
      deps,
      { nominationRecordId: "recNom1", guestRecordId: "recGuest1", podcastRecordId: "recPod1" },
      { disabled: true, pages: [] },
    );
    expect(request).not.toHaveBeenCalled();
  });

  it("one table's write failing doesn't stop or throw for the others", async () => {
    const { deps, request } = fakeAirtable();
    request.mockImplementation(async (path: string) => {
      if (path === "/PODCASTS/recPod1") throw new Error("boom");
      return { id: "x", fields: {} };
    });

    await expect(
      writeSeedingStatusToAirtable(
        deps,
        { nominationRecordId: "recNom1", guestRecordId: "recGuest1", podcastRecordId: "recPod1" },
        reportWith(true, true, true),
      ),
    ).resolves.toBeUndefined();

    expect(request).toHaveBeenCalledTimes(3);
  });
});

describe("writeGuestPageUrlToAirtable", () => {
  it("PATCHes only the dLogos URL onto the CONTACTS row", async () => {
    const { deps, request } = fakeAirtable();
    await writeGuestPageUrlToAirtable(deps, {
      guestRecordId: "recGuest1",
      guestPageUrl: "https://dlogos.xyz/ada-lovelace",
    });

    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]).toEqual([
      "/CONTACTS/recGuest1",
      { method: "PATCH", body: { fields: { "dLogos URL": "https://dlogos.xyz/ada-lovelace" } } },
    ]);
  });

  it("writes nothing when either the record id or the url is missing", async () => {
    const { deps, request } = fakeAirtable();
    await writeGuestPageUrlToAirtable(deps, { guestPageUrl: "https://dlogos.xyz/ada-lovelace" });
    await writeGuestPageUrlToAirtable(deps, { guestRecordId: "recGuest1" });
    await writeGuestPageUrlToAirtable(deps, {});
    expect(request).not.toHaveBeenCalled();
  });

  // Best-effort: the vote already succeeded, so a field-write hiccup must not surface as
  // a rejection that fails the activation.
  it("swallows a write failure instead of rejecting", async () => {
    const { deps, request } = fakeAirtable();
    request.mockImplementation(async () => {
      throw new Error("boom");
    });
    await expect(
      writeGuestPageUrlToAirtable(deps, { guestRecordId: "recGuest1", guestPageUrl: "https://dlogos.xyz/x" }),
    ).resolves.toBeUndefined();
  });
});

describe("writeNominationVoteFactsToAirtable", () => {
  it("PATCHes the dLogos URL and Campaign Tier onto the NOMINATIONS row", async () => {
    const { deps, request } = fakeAirtable();
    await writeNominationVoteFactsToAirtable(deps, {
      nominationRecordId: "recNom1",
      nominationPageUrl: "https://dlogos.xyz/podcasts/pod1/guests/ada-lovelace",
    });

    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]).toEqual([
      "/NOMINATIONS/recNom1",
      {
        method: "PATCH",
        body: {
          fields: {
            "dLogos URL": "https://dlogos.xyz/podcasts/pod1/guests/ada-lovelace",
            "Campaign Tier": "Lite",
          },
        },
      },
    ]);
  });

  it("writes nothing when the nomination page url is missing", async () => {
    const { deps, request } = fakeAirtable();
    await writeNominationVoteFactsToAirtable(deps, { nominationRecordId: "recNom1" });
    expect(request).not.toHaveBeenCalled();
  });

  // Best-effort: the vote already succeeded, so a field-write hiccup must not surface as
  // a rejection that fails the activation.
  it("swallows a write failure instead of rejecting", async () => {
    const { deps, request } = fakeAirtable();
    request.mockImplementation(async () => {
      throw new Error("boom");
    });
    await expect(
      writeNominationVoteFactsToAirtable(deps, {
        nominationRecordId: "recNom1",
        nominationPageUrl: "https://dlogos.xyz/x",
      }),
    ).resolves.toBeUndefined();
  });
});
