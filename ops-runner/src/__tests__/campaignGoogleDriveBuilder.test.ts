import { buildDriveCampaignFolders } from "../campaigns/googleDrive";
import type { DriveDeps } from "../services/googleDrive/types";
import type { CampaignVars } from "../campaigns/types";

const FOLDER_MIME = "application/vnd.google-apps.folder";

const VARS: CampaignVars = {
  campaignName: "Ada Lovelace x The Analytical Show",
  guestName: "Ada Lovelace",
  hostPodcastName: "The Analytical Show",
};

function makeDeps() {
  const files = {
    create: jest.fn(),
    list: jest.fn(),
  };
  const deps = { drive: { files } as unknown as DriveDeps["drive"], sharedDriveId: "0ASHARED" } as DriveDeps;
  return { deps, files };
}

// files.list is called once per ensureFolderPath segment (just the campaign name — it's
// created directly under the Shared Drive root), then once per ensureChildFolder
// subfolder lookup (7). Every list call here misses so every folder is created fresh,
// in traversal order.
function mockAllMissing(files: ReturnType<typeof makeDeps>["files"]) {
  files.list.mockResolvedValue({ data: { files: [] } });
  let n = 0;
  files.create.mockImplementation(async ({ requestBody }: { requestBody: { name: string } }) => ({
    data: { id: `id${n++}`, name: requestBody.name, mimeType: FOLDER_MIME },
  }));
}

describe("buildDriveCampaignFolders", () => {
  it("creates <campaign name> directly under the Shared Drive root, plus all 7 fixed subfolders", async () => {
    const { deps, files } = makeDeps();
    mockAllMissing(files);

    const out = await buildDriveCampaignFolders(deps, VARS);

    const createdNames = files.create.mock.calls.map((c) => c[0].requestBody.name);
    expect(createdNames).toEqual([
      "Ada Lovelace x The Analytical Show",
      "Default Templates",
      "Memes",
      "Fan Quotes",
      "Fan Videos",
      "Milestones",
      "Key Catalysts",
      "Boosting",
    ]);

    // the campaign folder's parent is the Shared Drive root itself, not a "Campaigns" folder
    const campaignFolderCreate = files.create.mock.calls.find(
      (c) => c[0].requestBody.name === "Ada Lovelace x The Analytical Show"
    );
    expect(campaignFolderCreate?.[0].requestBody.parents).toEqual(["0ASHARED"]);

    expect(out.campaignFolderId).toBe("id0");
    expect(out.campaignFolderUrl).toBe("https://drive.google.com/drive/folders/id0");
    expect(Object.keys(out.subfolders)).toEqual([
      "Default Templates",
      "Memes",
      "Fan Quotes",
      "Fan Videos",
      "Milestones",
      "Key Catalysts",
      "Boosting",
    ]);
    expect(out.subfolders["Fan Quotes"].name).toBe("Fan Quotes");

    // subfolders are created under the campaign folder, not the shared-drive root
    const fanQuotesCreate = files.create.mock.calls.find((c) => c[0].requestBody.name === "Fan Quotes");
    expect(fanQuotesCreate?.[0].requestBody.parents).toEqual(["id0"]);
  });

  it("is idempotent: re-running against existing folders creates nothing new", async () => {
    const { deps, files } = makeDeps();
    // campaign folder exists, all 7 subfolders exist
    files.list
      .mockResolvedValueOnce({ data: { files: [{ id: "camp1", name: VARS.campaignName, mimeType: FOLDER_MIME }] } })
      .mockResolvedValue({ data: { files: [{ id: "sub", name: "x", mimeType: FOLDER_MIME }] } });

    const out = await buildDriveCampaignFolders(deps, VARS);

    expect(files.create).not.toHaveBeenCalled();
    expect(out.campaignFolderId).toBe("camp1");
  });
});
