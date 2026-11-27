import { renderHook, waitFor } from "@testing-library/react";
import type { PublicBeneficiaryResponse } from "@/interfaces/pledge";
import { useNominationBeneficiary } from "@/components/podcast/pledging/useNominationBeneficiary";

/**
 * THE SSR SEED IS SPENT ONCE, AND THE ADMIN CONTROL DEPENDS ON THAT.
 *
 * getServerSideProps resolves the beneficiary so the Pledges section can name the
 * recipient in the server's HTML instead of rendering a subtitle-less section and filling
 * it in after hydration. The risk a seed introduces is the opposite failure: an admin
 * reassigns the beneficiary, the section bumps `reloadToken`, and a seed that outlived its
 * first pass answers with the organization that was there when the page was requested.
 *
 * So: present on the first render, gone on every read after it.
 */

const PODCAST_ID = "00000000-0000-4000-8000-000000000301";
const NOMINEE_ID = "00000000-0000-4000-8000-000000000201";

const seeded = {
  organization: {
    id: "00000000-0000-4000-8000-000000000101",
    name: "Seeded Foundation",
    display_name: "Seeded Foundation",
    ein: "12-3456789",
    website_url: null,
    display_description: null,
    long_description: null,
    social_links: null,
    image_url: null,
    backdrop_image_url: null,
  },
  assignment_id: null,
  set_by_role: "admin",
} as unknown as PublicBeneficiaryResponse;

const fetched = {
  ...seeded,
  organization: { ...seeded.organization, name: "Reassigned Trust" },
} as PublicBeneficiaryResponse;

const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({ success: true, data: fetched }),
  });
});

describe("useNominationBeneficiary with an SSR seed", () => {
  it("is ready on the very first render, with no request made", () => {
    const { result } = renderHook(() =>
      useNominationBeneficiary({
        podcastId: PODCAST_ID,
        nomineeProfileId: NOMINEE_ID,
        initialBeneficiary: seeded,
      })
    );

    // `result.current` after renderHook is the FIRST render's value, which is the one the
    // server would have produced. `loading` here is the bug: the section's subtitle
    // returns null while pending and the cause window does not render at all.
    expect(result.current.status).toBe("ready");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("goes to the network when the admin reassigns, rather than repeating the seed", async () => {
    const { result, rerender } = renderHook(
      ({ token }) =>
        useNominationBeneficiary({
          podcastId: PODCAST_ID,
          nomineeProfileId: NOMINEE_ID,
          reloadToken: token,
          initialBeneficiary: seeded,
        }),
      { initialProps: { token: 0 } }
    );

    rerender({ token: 1 });

    await waitFor(() => {
      expect(result.current.status).toBe("ready");
      if (result.current.status === "ready") {
        expect(result.current.beneficiary.organization.name).toBe("Reassigned Trust");
      }
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fetches as it always did when nothing was seeded", async () => {
    const { result } = renderHook(() =>
      useNominationBeneficiary({
        podcastId: PODCAST_ID,
        nomineeProfileId: NOMINEE_ID,
      })
    );

    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
