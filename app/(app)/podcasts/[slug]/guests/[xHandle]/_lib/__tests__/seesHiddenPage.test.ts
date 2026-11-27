jest.mock("@/app/_shared/lib/hubViewer", () => ({ loadHubViewer: jest.fn() }));

import { seesHiddenPage } from "../loadNominationPage";
import { loadHubViewer } from "@/app/_shared/lib/hubViewer";

const mockViewer = loadHubViewer as jest.Mock;
const PODCAST = "10000000-0000-4000-8000-000000000001";

describe("seesHiddenPage", () => {
  beforeEach(() => jest.clearAllMocks());

  it("lets an admin through without a read", async () => {
    const podcastId = jest.fn(async () => PODCAST);
    await expect(seesHiddenPage(true, "brian@dlogos.xyz", podcastId)).resolves.toBe(true);
    expect(podcastId).not.toHaveBeenCalled();
  });

  it("lets the podcast's manager through, so they can unhide it", async () => {
    mockViewer.mockResolvedValue("manager");
    await expect(seesHiddenPage(false, "host@show.fm", async () => PODCAST)).resolves.toBe(true);
    expect(mockViewer).toHaveBeenCalledWith("host@show.fm", PODCAST);
  });

  it("keeps everyone else out", async () => {
    mockViewer.mockResolvedValue(null);
    await expect(seesHiddenPage(false, "fan@example.com", async () => PODCAST)).resolves.toBe(false);
    await expect(seesHiddenPage(false, null, async () => PODCAST)).resolves.toBe(false);
  });
});
