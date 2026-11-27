import * as drive from "../services/googleDrive";
import type { DriveDeps } from "../services/googleDrive/types";

const FOLDER_MIME = "application/vnd.google-apps.folder";

function makeDeps() {
  const files = {
    create: jest.fn(),
    list: jest.fn(),
    get: jest.fn(),
    update: jest.fn(),
  };
  const deps = { drive: { files } as unknown as DriveDeps["drive"], sharedDriveId: "0ASHARED" } as DriveDeps;
  return { deps, files };
}

describe("createFolder", () => {
  it("creates a folder under the shared-drive root by default with all-drives support", async () => {
    const { deps, files } = makeDeps();
    files.create.mockResolvedValueOnce({ data: { id: "idNew", name: "reports", mimeType: FOLDER_MIME } });

    const res = await drive.createFolder(deps, "reports");

    expect(res.id).toBe("idNew");
    expect(files.create).toHaveBeenCalledWith(
      expect.objectContaining({
        requestBody: expect.objectContaining({ name: "reports", mimeType: FOLDER_MIME, parents: ["0ASHARED"] }),
        supportsAllDrives: true,
      })
    );
  });
});

describe("findFolder", () => {
  it("queries by escaped name + folder mime + parent and returns the first match", async () => {
    const { deps, files } = makeDeps();
    files.list.mockResolvedValueOnce({ data: { files: [{ id: "idA", name: "a", mimeType: FOLDER_MIME }] } });

    const res = await drive.findFolder(deps, "a b's", "parent1");

    expect(res?.id).toBe("idA");
    const arg = files.list.mock.calls[0][0];
    expect(arg.q).toContain("name = 'a b\\'s'"); // single quote escaped
    expect(arg.q).toContain(`mimeType = '${FOLDER_MIME}'`);
    expect(arg.q).toContain("'parent1' in parents");
    expect(arg.q).toContain("trashed = false");
    expect(arg).toMatchObject({ supportsAllDrives: true, includeItemsFromAllDrives: true, corpora: "drive", driveId: "0ASHARED" });
  });

  it("returns null when there is no match", async () => {
    const { deps, files } = makeDeps();
    files.list.mockResolvedValueOnce({ data: { files: [] } });
    expect(await drive.findFolder(deps, "missing")).toBeNull();
  });
});

describe("ensureFolderPath", () => {
  it("reuses existing segments and creates only the missing ones (idempotent)", async () => {
    const { deps, files } = makeDeps();
    // 'a' exists under root; 'b' does not exist under 'a'
    files.list
      .mockResolvedValueOnce({ data: { files: [{ id: "idA", name: "a", mimeType: FOLDER_MIME }] } })
      .mockResolvedValueOnce({ data: { files: [] } });
    files.create.mockResolvedValueOnce({ data: { id: "idB", name: "b", mimeType: FOLDER_MIME } });

    const finalId = await drive.ensureFolderPath(deps, "a/b");

    expect(finalId).toBe("idB");
    expect(files.create).toHaveBeenCalledTimes(1);
    expect(files.create).toHaveBeenCalledWith(
      expect.objectContaining({ requestBody: expect.objectContaining({ name: "b", parents: ["idA"] }) })
    );
  });
});

describe("listChildren", () => {
  it("lists children of a folder across pages", async () => {
    const { deps, files } = makeDeps();
    files.list
      .mockResolvedValueOnce({ data: { files: [{ id: "1", name: "one", mimeType: FOLDER_MIME }], nextPageToken: "tok" } })
      .mockResolvedValueOnce({ data: { files: [{ id: "2", name: "two", mimeType: FOLDER_MIME }] } });

    const res = await drive.listChildren(deps, "folderX");

    expect(res.map((f) => f.id)).toEqual(["1", "2"]);
    expect(files.list.mock.calls[0][0].q).toContain("'folderX' in parents");
    expect(files.list.mock.calls[1][0].pageToken).toBe("tok");
  });
});

describe("moveFile", () => {
  it("fetches current parents then swaps them via add/removeParents", async () => {
    const { deps, files } = makeDeps();
    files.get.mockResolvedValueOnce({ data: { id: "f1", name: "f", mimeType: FOLDER_MIME, parents: ["oldP"] } });
    files.update.mockResolvedValueOnce({ data: { id: "f1", name: "f", mimeType: FOLDER_MIME, parents: ["newP"] } });

    const res = await drive.moveFile(deps, "f1", "newP");

    expect(res.parents).toEqual(["newP"]);
    expect(files.update).toHaveBeenCalledWith(
      expect.objectContaining({ fileId: "f1", addParents: "newP", removeParents: "oldP", supportsAllDrives: true })
    );
  });
});

describe("renameFile", () => {
  it("updates the name field", async () => {
    const { deps, files } = makeDeps();
    files.update.mockResolvedValueOnce({ data: { id: "f1", name: "new", mimeType: FOLDER_MIME } });

    const res = await drive.renameFile(deps, "f1", "new");

    expect(res.name).toBe("new");
    expect(files.update).toHaveBeenCalledWith(
      expect.objectContaining({ fileId: "f1", requestBody: { name: "new" }, supportsAllDrives: true })
    );
  });
});

describe("uploadFile", () => {
  it("creates a file with a string media body under the given parent", async () => {
    const { deps, files } = makeDeps();
    files.create.mockResolvedValueOnce({ data: { id: "up1", name: "seo.md", mimeType: "text/markdown" } });

    const res = await drive.uploadFile(deps, {
      name: "seo.md",
      parentId: "P1",
      mimeType: "text/markdown",
      body: "# SEO template",
    });

    expect(res.id).toBe("up1");
    const arg = files.create.mock.calls[0][0];
    expect(arg.requestBody).toMatchObject({ name: "seo.md", parents: ["P1"], mimeType: "text/markdown" });
    expect(arg.media).toMatchObject({ mimeType: "text/markdown", body: "# SEO template" });
    expect(arg.supportsAllDrives).toBe(true);
  });

  it("wraps a Buffer body in a readable stream", async () => {
    const { deps, files } = makeDeps();
    files.create.mockResolvedValueOnce({ data: { id: "up2", name: "clip.mp4", mimeType: "video/mp4" } });

    await drive.uploadFile(deps, {
      name: "clip.mp4",
      parentId: "P1",
      mimeType: "video/mp4",
      body: Buffer.from([1, 2, 3]),
    });

    const arg = files.create.mock.calls[0][0];
    expect(typeof arg.media.body.pipe).toBe("function"); // a Readable, not the raw Buffer
  });
});

describe("getDriveDeps / isDriveConfigured", () => {
  const OLD_ENV = process.env;
  const b64 = (obj: unknown) => Buffer.from(JSON.stringify(obj), "utf8").toString("base64");
  const VALID_SA = {
    type: "service_account",
    client_email: "svc@project.iam.gserviceaccount.com",
    private_key: "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n",
  };
  afterEach(() => {
    process.env = OLD_ENV;
    jest.resetModules();
  });

  it("is unconfigured and throws when env is missing", () => {
    process.env = { ...OLD_ENV };
    delete process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
    delete process.env.GOOGLE_SHARED_DRIVE_ID;
    jest.resetModules();
    const d = require("../services/googleDrive");
    expect(d.isDriveConfigured()).toBe(false);
    expect(() => d.getDriveDeps()).toThrow(/Google Drive not configured/);
  });

  it("composes auth + shared-drive id into DriveDeps when configured", () => {
    process.env = { ...OLD_ENV, GOOGLE_SERVICE_ACCOUNT_KEY: b64(VALID_SA), GOOGLE_SHARED_DRIVE_ID: "0ASHARED" };
    jest.resetModules();
    const d = require("../services/googleDrive");
    expect(d.isDriveConfigured()).toBe(true);
    const deps = d.getDriveDeps();
    expect(deps.sharedDriveId).toBe("0ASHARED");
    expect(deps.drive.files).toBeDefined();
  });
});
