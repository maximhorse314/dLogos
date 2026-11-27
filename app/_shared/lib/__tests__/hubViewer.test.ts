const mockCanManage = jest.fn();
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
jest.mock("@/services/podcasts", () => ({ canManage: (...a: unknown[]) => mockCanManage(...a), managesAnyPodcast: jest.fn() }));

import { loadHubViewer } from "@/app/_shared/lib/hubViewer";

const PODCAST = "10000000-0000-4000-8000-000000000001";

describe("loadHubViewer", () => {
  beforeEach(() => jest.clearAllMocks());

  it("is null signed out, without a read", async () => {
    await expect(loadHubViewer(null, PODCAST)).resolves.toBeNull();
    expect(mockCanManage).not.toHaveBeenCalled();
  });

  it("is admin for a dLogos address, without a read", async () => {
    await expect(loadHubViewer("brian@dlogos.xyz", PODCAST)).resolves.toBe("admin");
    expect(mockCanManage).not.toHaveBeenCalled();
  });

  it("is manager only when the podcast grants it", async () => {
    mockCanManage.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await expect(loadHubViewer("host@show.fm", PODCAST)).resolves.toBe("manager");
    await expect(loadHubViewer("fan@show.fm", PODCAST)).resolves.toBeNull();
    expect(mockCanManage).toHaveBeenCalledWith("db", { actor: { email: "host@show.fm" }, podcastId: PODCAST });
  });
});
