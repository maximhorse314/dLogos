# ops-runner ↔ Google Workspace (Drive) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Connect the ops-runner backend to Google Workspace so it can create and manage folders (and organize items) in a Google Drive Shared Drive, via a reusable auth core.

**Architecture:** A memoized Google auth singleton (`services/googleWorkspace/`, mirrors `services/supabase.ts`) builds a `GoogleAuth` from a base64 service-account key + a scope registry. A Drive service (`services/googleDrive/`) exposes phase-1 operations as pure functions that take an **injected** `drive` client (mirrors `services/resend/`), so they unit-test without network. A smoke-test script proves the real connection.

**Tech Stack:** TypeScript (CommonJS + `tsx`), `googleapis` (bundles `google-auth-library`), Jest, Supabase (unused here). All work is inside `ops-runner/`.

## Global Constraints

- All commands run from **inside `ops-runner/`** (`cd ops-runner`); it is its own npm project excluded from the Next app.
- Keep `npm test` and `npm run typecheck` green before every commit.
- Secrets come from the droplet env — **never commit a key**. Config is read only via the `config` object in `src/config.ts` (through its `optional()` helper); never `process.env` scattered elsewhere.
- Service functions receive dependencies as arguments (injected deps), so they are unit-testable in isolation.
- Tests live in `ops-runner/src/__tests__/` and must run **without network access**.
- Drive scope for phase 1: `https://www.googleapis.com/auth/drive` (verbatim).
- Every Drive call that touches a Shared Drive MUST pass `supportsAllDrives: true`; list/search calls additionally pass `corpora: 'drive'`, `driveId`, `includeItemsFromAllDrives: true`.

## File Structure

- Create `ops-runner/src/services/googleWorkspace/scopes.ts` — the scope registry.
- Create `ops-runner/src/services/googleWorkspace/auth.ts` — pure base64→credentials parser.
- Create `ops-runner/src/services/googleWorkspace/index.ts` — `getGoogleAuth()` singleton, `isGoogleConfigured()`, `GoogleAuthClient` type.
- Create `ops-runner/src/services/googleDrive/types.ts` — `DriveDeps`, `DriveFile`.
- Create `ops-runner/src/services/googleDrive/client.ts` — `getDriveClient(auth)`.
- Create `ops-runner/src/services/googleDrive/index.ts` — the Drive operations.
- Create `ops-runner/src/scripts/google-drive-smoke.ts` — real-API E2E script.
- Modify `ops-runner/src/config.ts` — add `googleServiceAccountKey`, `googleSharedDriveId`.
- Modify `ops-runner/package.json` — add `googleapis` dependency.
- Modify `ops-runner/.env.example` — document the two new env vars.
- Create tests: `config.google.test.ts`, `googleWorkspaceAuth.test.ts`, `googleDrive.test.ts`.
- Create `docs/architecture/google-workspace.md`; modify `docs/README.md`; modify `deploy.md`; flip Status in the spec.

---

### Task 1: Dependency + config env fields

**Files:**
- Modify: `ops-runner/package.json` (add `googleapis`)
- Modify: `ops-runner/src/config.ts:5-30` (add two fields)
- Modify: `ops-runner/.env.example` (append a Google section)
- Test: `ops-runner/src/__tests__/config.google.test.ts`

**Interfaces:**
- Produces: `config.googleServiceAccountKey: string | null`, `config.googleSharedDriveId: string | null`.

- [ ] **Step 1: Install the dependency**

Run:
```bash
cd ops-runner && npm install googleapis
```
Expected: `googleapis` added to `dependencies` in `ops-runner/package.json`, `package-lock.json` updated, no errors.

- [ ] **Step 2: Write the failing config test**

Create `ops-runner/src/__tests__/config.google.test.ts`:
```ts
describe("config google fields", () => {
  const OLD_ENV = process.env;
  afterEach(() => {
    process.env = OLD_ENV;
  });

  it("exposes the google service-account key and shared drive id from env", () => {
    process.env = { ...OLD_ENV, GOOGLE_SERVICE_ACCOUNT_KEY: "abc", GOOGLE_SHARED_DRIVE_ID: "0AX" };
    jest.resetModules();
    const { config } = require("../config");
    expect(config.googleServiceAccountKey).toBe("abc");
    expect(config.googleSharedDriveId).toBe("0AX");
  });

  it("defaults them to null when unset", () => {
    process.env = { ...OLD_ENV };
    delete process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
    delete process.env.GOOGLE_SHARED_DRIVE_ID;
    jest.resetModules();
    const { config } = require("../config");
    expect(config.googleServiceAccountKey).toBeNull();
    expect(config.googleSharedDriveId).toBeNull();
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `cd ops-runner && npx jest config.google -t "exposes the google" -v`
Expected: FAIL — `config.googleServiceAccountKey` is `undefined` (field not yet added).

- [ ] **Step 4: Add the config fields**

In `ops-runner/src/config.ts`, add these two lines inside the `config` object (after the `grokBaseUrl` line, before the `llmRequestTimeoutMs` block):
```ts
  googleServiceAccountKey: optional("GOOGLE_SERVICE_ACCOUNT_KEY"),
  googleSharedDriveId: optional("GOOGLE_SHARED_DRIVE_ID"),
```

- [ ] **Step 5: Document the env vars**

Append to `ops-runner/.env.example`:
```bash

# Google Workspace (Drive) — service account
# Base64-encoded service-account JSON key (see deploy.md). Empty = Google disabled.
GOOGLE_SERVICE_ACCOUNT_KEY=
# The Shared Drive id (URL segment after /folders/) the SA is a Content Manager of.
# Staging and prod MUST use different Shared Drive ids.
GOOGLE_SHARED_DRIVE_ID=
```

- [ ] **Step 6: Run tests + typecheck**

Run: `cd ops-runner && npx jest config.google -v && npm run typecheck`
Expected: config.google tests PASS; typecheck clean.

- [ ] **Step 7: Commit**

```bash
cd ops-runner && git add package.json package-lock.json src/config.ts .env.example src/__tests__/config.google.test.ts
git commit -m "feat(ops-runner): add googleapis dep + Google Drive config env fields

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 2: Google Workspace auth core

**Files:**
- Create: `ops-runner/src/services/googleWorkspace/scopes.ts`
- Create: `ops-runner/src/services/googleWorkspace/auth.ts`
- Create: `ops-runner/src/services/googleWorkspace/index.ts`
- Test: `ops-runner/src/__tests__/googleWorkspaceAuth.test.ts`

**Interfaces:**
- Consumes: `config.googleServiceAccountKey`, `config.googleSharedDriveId` (Task 1).
- Produces:
  - `GOOGLE_SCOPES: readonly string[]`
  - `parseServiceAccountKey(base64: string): ServiceAccountCredentials` where `ServiceAccountCredentials = { client_email: string; private_key: string; [k: string]: unknown }`
  - `isGoogleConfigured(): boolean`
  - `getGoogleAuth(): GoogleAuthClient` where `GoogleAuthClient = InstanceType<typeof google.auth.GoogleAuth>`

- [ ] **Step 1: Create the scope registry**

Create `ops-runner/src/services/googleWorkspace/scopes.ts`:
```ts
// One canonical scope list for all Google tools. Adding a new tool (Sheets, Docs,
// Calendar) extends this array; nothing else in the auth core changes.
export const GOOGLE_SCOPES = ["https://www.googleapis.com/auth/drive"] as const;
```

- [ ] **Step 2: Write the failing auth-parser test**

Create `ops-runner/src/__tests__/googleWorkspaceAuth.test.ts`:
```ts
import { parseServiceAccountKey } from "../services/googleWorkspace/auth";

const b64 = (obj: unknown) => Buffer.from(JSON.stringify(obj), "utf8").toString("base64");
const VALID = {
  type: "service_account",
  client_email: "svc@project.iam.gserviceaccount.com",
  private_key: "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n",
};

describe("parseServiceAccountKey", () => {
  it("decodes a base64 JSON service-account key", () => {
    const parsed = parseServiceAccountKey(b64(VALID));
    expect(parsed.client_email).toBe(VALID.client_email);
    expect(parsed.private_key).toBe(VALID.private_key);
  });

  it("throws on payloads that are not valid JSON", () => {
    const bad = Buffer.from("not json at all", "utf8").toString("base64");
    expect(() => parseServiceAccountKey(bad)).toThrow(/valid base64-encoded JSON/);
  });

  it("throws when client_email / private_key are missing", () => {
    expect(() => parseServiceAccountKey(b64({ type: "service_account" }))).toThrow(/missing client_email\/private_key/);
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `cd ops-runner && npx jest googleWorkspaceAuth -v`
Expected: FAIL — cannot find module `../services/googleWorkspace/auth`.

- [ ] **Step 4: Implement the parser**

Create `ops-runner/src/services/googleWorkspace/auth.ts`:
```ts
export interface ServiceAccountCredentials {
  client_email: string;
  private_key: string;
  [key: string]: unknown;
}

// Decode the base64 env blob into a service-account credentials object.
// Buffer.from(..,"base64") is lenient (never throws), so validity is enforced by
// JSON.parse + a required-field check, both surfaced as clear config errors.
export function parseServiceAccountKey(base64: string): ServiceAccountCredentials {
  const json = Buffer.from(base64, "base64").toString("utf8");
  let parsed: ServiceAccountCredentials;
  try {
    parsed = JSON.parse(json) as ServiceAccountCredentials;
  } catch {
    throw new Error("GOOGLE_SERVICE_ACCOUNT_KEY is not valid base64-encoded JSON");
  }
  if (!parsed.client_email || !parsed.private_key) {
    throw new Error("GOOGLE_SERVICE_ACCOUNT_KEY missing client_email/private_key");
  }
  return parsed;
}
```

- [ ] **Step 5: Run the parser test to verify it passes**

Run: `cd ops-runner && npx jest googleWorkspaceAuth -v`
Expected: PASS (3 tests).

- [ ] **Step 6: Write the failing singleton tests**

Append to `ops-runner/src/__tests__/googleWorkspaceAuth.test.ts`:
```ts
describe("isGoogleConfigured / getGoogleAuth", () => {
  const OLD_ENV = process.env;
  afterEach(() => {
    process.env = OLD_ENV;
  });

  it("isGoogleConfigured is false when env is missing", () => {
    process.env = { ...OLD_ENV };
    delete process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
    delete process.env.GOOGLE_SHARED_DRIVE_ID;
    jest.resetModules();
    const { isGoogleConfigured } = require("../services/googleWorkspace");
    expect(isGoogleConfigured()).toBe(false);
  });

  it("isGoogleConfigured is true when both env vars are set", () => {
    process.env = { ...OLD_ENV, GOOGLE_SERVICE_ACCOUNT_KEY: b64(VALID), GOOGLE_SHARED_DRIVE_ID: "0ASHARED" };
    jest.resetModules();
    const { isGoogleConfigured } = require("../services/googleWorkspace");
    expect(isGoogleConfigured()).toBe(true);
  });

  it("getGoogleAuth throws a clear error when the key env is unset", () => {
    process.env = { ...OLD_ENV };
    delete process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
    jest.resetModules();
    const { getGoogleAuth } = require("../services/googleWorkspace");
    expect(() => getGoogleAuth()).toThrow(/GOOGLE_SERVICE_ACCOUNT_KEY/);
  });

  it("getGoogleAuth builds and memoizes a GoogleAuth when configured", () => {
    process.env = { ...OLD_ENV, GOOGLE_SERVICE_ACCOUNT_KEY: b64(VALID), GOOGLE_SHARED_DRIVE_ID: "0ASHARED" };
    jest.resetModules();
    const { getGoogleAuth } = require("../services/googleWorkspace");
    const a = getGoogleAuth();
    const b = getGoogleAuth();
    expect(a).toBeDefined();
    expect(a).toBe(b); // memoized singleton
  });
});
```

- [ ] **Step 7: Run the singleton tests to verify they fail**

Run: `cd ops-runner && npx jest googleWorkspaceAuth -v`
Expected: FAIL — cannot find module `../services/googleWorkspace` (the index).

- [ ] **Step 8: Implement the auth singleton**

Create `ops-runner/src/services/googleWorkspace/index.ts`:
```ts
import { google } from "googleapis";
import { config } from "../../config";
import { GOOGLE_SCOPES } from "./scopes";
import { parseServiceAccountKey } from "./auth";

export { parseServiceAccountKey } from "./auth";
export type { ServiceAccountCredentials } from "./auth";
export { GOOGLE_SCOPES } from "./scopes";

// The concrete auth-client type google.drive({ auth }) accepts.
export type GoogleAuthClient = InstanceType<typeof google.auth.GoogleAuth>;

let auth: GoogleAuthClient | null = null;

// True only when both the credentials and a target Shared Drive are configured.
export function isGoogleConfigured(): boolean {
  return Boolean(config.googleServiceAccountKey && config.googleSharedDriveId);
}

// Memoized singleton (mirrors services/supabase.ts). Builds one GoogleAuth from the
// base64 SA key + the scope registry; google-auth-library handles token refresh.
export function getGoogleAuth(): GoogleAuthClient {
  if (auth) return auth;
  if (!config.googleServiceAccountKey) {
    throw new Error("Google not configured: set GOOGLE_SERVICE_ACCOUNT_KEY");
  }
  const credentials = parseServiceAccountKey(config.googleServiceAccountKey);
  auth = new google.auth.GoogleAuth({ credentials, scopes: [...GOOGLE_SCOPES] });
  return auth;
}
```

- [ ] **Step 9: Run all auth-core tests + typecheck**

Run: `cd ops-runner && npx jest googleWorkspaceAuth -v && npm run typecheck`
Expected: all PASS; typecheck clean.

- [ ] **Step 10: Commit**

```bash
cd ops-runner && git add src/services/googleWorkspace src/__tests__/googleWorkspaceAuth.test.ts
git commit -m "feat(ops-runner): Google Workspace auth core (scopes + SA-key singleton)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 3: Drive service (client + operations)

**Files:**
- Create: `ops-runner/src/services/googleDrive/types.ts`
- Create: `ops-runner/src/services/googleDrive/client.ts`
- Create: `ops-runner/src/services/googleDrive/index.ts`
- Test: `ops-runner/src/__tests__/googleDrive.test.ts`

**Interfaces:**
- Consumes: `GoogleAuthClient` from `../googleWorkspace` (Task 2).
- Produces:
  - `DriveDeps = { drive: drive_v3.Drive; sharedDriveId: string }`, `DriveFile = { id: string; name: string; mimeType: string; parents?: string[] }`
  - `getDriveClient(auth: GoogleAuthClient): drive_v3.Drive`
  - `createFolder(deps, name, parentId?): Promise<DriveFile>`
  - `findFolder(deps, name, parentId?): Promise<DriveFile | null>`
  - `ensureFolderPath(deps, path): Promise<string>`
  - `listChildren(deps, folderId): Promise<DriveFile[]>`
  - `getFile(deps, fileId): Promise<DriveFile>`
  - `renameFile(deps, fileId, name): Promise<DriveFile>`
  - `moveFile(deps, fileId, newParentId): Promise<DriveFile>`

- [ ] **Step 1: Create the Drive types**

Create `ops-runner/src/services/googleDrive/types.ts`:
```ts
import type { drive_v3 } from "googleapis";

export interface DriveDeps {
  drive: drive_v3.Drive;
  sharedDriveId: string;
}

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  parents?: string[];
}
```

- [ ] **Step 2: Create the Drive client factory**

Create `ops-runner/src/services/googleDrive/client.ts`:
```ts
import { google, type drive_v3 } from "googleapis";
import type { GoogleAuthClient } from "../googleWorkspace";

// Build a Drive v3 client from the shared auth core. Kept separate so Drive
// operations (index.ts) can take an injected client and unit-test without network.
export function getDriveClient(auth: GoogleAuthClient): drive_v3.Drive {
  return google.drive({ version: "v3", auth });
}
```

- [ ] **Step 3: Write the failing Drive operations test**

Create `ops-runner/src/__tests__/googleDrive.test.ts`:
```ts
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
```

- [ ] **Step 4: Run the test to verify it fails**

Run: `cd ops-runner && npx jest googleDrive -v`
Expected: FAIL — cannot find module `../services/googleDrive`.

- [ ] **Step 5: Implement the Drive operations**

Create `ops-runner/src/services/googleDrive/index.ts`:
```ts
import type { DriveDeps, DriveFile } from "./types";

export type { DriveDeps, DriveFile } from "./types";
export { getDriveClient } from "./client";

const FOLDER_MIME = "application/vnd.google-apps.folder";
const FILE_FIELDS = "id,name,mimeType,parents";

// Escape backslashes and single quotes for use inside a Drive query string literal.
function escapeQueryValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

// Shared-Drive params required on every list/search so results include the drive.
function sharedDriveListParams(driveId: string) {
  return {
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
    corpora: "drive" as const,
    driveId,
  };
}

export async function findFolder(deps: DriveDeps, name: string, parentId?: string): Promise<DriveFile | null> {
  const parent = parentId ?? deps.sharedDriveId;
  const q = [
    `name = '${escapeQueryValue(name)}'`,
    `mimeType = '${FOLDER_MIME}'`,
    `'${parent}' in parents`,
    "trashed = false",
  ].join(" and ");
  const res = await deps.drive.files.list({
    q,
    fields: `files(${FILE_FIELDS})`,
    pageSize: 1,
    ...sharedDriveListParams(deps.sharedDriveId),
  });
  const file = res.data.files?.[0];
  return file ? (file as DriveFile) : null;
}

export async function createFolder(deps: DriveDeps, name: string, parentId?: string): Promise<DriveFile> {
  const parent = parentId ?? deps.sharedDriveId;
  const res = await deps.drive.files.create({
    requestBody: { name, mimeType: FOLDER_MIME, parents: [parent] },
    fields: FILE_FIELDS,
    supportsAllDrives: true,
  });
  return res.data as DriveFile;
}

// Idempotent: find-or-create each segment in order, descending. Re-running returns
// the same final folder id and creates nothing new.
export async function ensureFolderPath(deps: DriveDeps, path: string): Promise<string> {
  const segments = path.split("/").map((s) => s.trim()).filter(Boolean);
  let parentId = deps.sharedDriveId;
  for (const segment of segments) {
    const existing = await findFolder(deps, segment, parentId);
    parentId = existing ? existing.id : (await createFolder(deps, segment, parentId)).id;
  }
  return parentId;
}

export async function listChildren(deps: DriveDeps, folderId: string): Promise<DriveFile[]> {
  const files: DriveFile[] = [];
  let pageToken: string | undefined;
  do {
    const res = await deps.drive.files.list({
      q: `'${folderId}' in parents and trashed = false`,
      fields: `nextPageToken, files(${FILE_FIELDS})`,
      pageSize: 100,
      pageToken,
      ...sharedDriveListParams(deps.sharedDriveId),
    });
    for (const f of res.data.files ?? []) files.push(f as DriveFile);
    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);
  return files;
}

export async function getFile(deps: DriveDeps, fileId: string): Promise<DriveFile> {
  const res = await deps.drive.files.get({
    fileId,
    fields: FILE_FIELDS,
    supportsAllDrives: true,
  });
  return res.data as DriveFile;
}

export async function renameFile(deps: DriveDeps, fileId: string, name: string): Promise<DriveFile> {
  const res = await deps.drive.files.update({
    fileId,
    requestBody: { name },
    fields: FILE_FIELDS,
    supportsAllDrives: true,
  });
  return res.data as DriveFile;
}

// Move by swapping parents. Drive needs the current parents to remove them.
export async function moveFile(deps: DriveDeps, fileId: string, newParentId: string): Promise<DriveFile> {
  const current = await getFile(deps, fileId);
  const removeParents = (current.parents ?? []).join(",");
  const res = await deps.drive.files.update({
    fileId,
    addParents: newParentId,
    removeParents: removeParents || undefined,
    requestBody: {},
    fields: FILE_FIELDS,
    supportsAllDrives: true,
  });
  return res.data as DriveFile;
}
```

- [ ] **Step 6: Run the Drive tests to verify they pass**

Run: `cd ops-runner && npx jest googleDrive -v`
Expected: all PASS.

- [ ] **Step 7: Run the full suite + typecheck**

Run: `cd ops-runner && npm test && npm run typecheck`
Expected: entire suite PASS; typecheck clean.

- [ ] **Step 8: Commit**

```bash
cd ops-runner && git add src/services/googleDrive src/__tests__/googleDrive.test.ts
git commit -m "feat(ops-runner): Google Drive service (folder + organize ops, Shared-Drive aware)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 4: Smoke-test script

**Files:**
- Create: `ops-runner/src/scripts/google-drive-smoke.ts`

**Interfaces:**
- Consumes: `getGoogleAuth`, `isGoogleConfigured` (Task 2); `getDriveClient`, Drive ops (Task 3); `config` (Task 1).

- [ ] **Step 1: Write the script**

Create `ops-runner/src/scripts/google-drive-smoke.ts`:
```ts
import { config } from "../config";
import { getGoogleAuth, isGoogleConfigured } from "../services/googleWorkspace";
import { getDriveClient } from "../services/googleDrive/client";
import * as drive from "../services/googleDrive";
import type { DriveDeps } from "../services/googleDrive/types";

// Manual end-to-end proof against the real Drive API. Requires
// GOOGLE_SERVICE_ACCOUNT_KEY + GOOGLE_SHARED_DRIVE_ID in the environment.
// Run: cd ops-runner && npx tsx src/scripts/google-drive-smoke.ts
async function main() {
  if (!isGoogleConfigured()) {
    throw new Error("Set GOOGLE_SERVICE_ACCOUNT_KEY and GOOGLE_SHARED_DRIVE_ID first.");
  }
  const deps: DriveDeps = {
    drive: getDriveClient(getGoogleAuth()),
    sharedDriveId: config.googleSharedDriveId as string,
  };

  console.log("ensureFolderPath('ops-runner-smoke/child')...");
  const childId = await drive.ensureFolderPath(deps, "ops-runner-smoke/child");
  console.log("  child folder id:", childId);

  const rootId = await drive.ensureFolderPath(deps, "ops-runner-smoke");
  console.log("listChildren('ops-runner-smoke'):", (await drive.listChildren(deps, rootId)).map((f) => f.name));

  console.log("renameFile(child -> child-renamed)...");
  await drive.renameFile(deps, childId, "child-renamed");

  const otherId = await drive.ensureFolderPath(deps, "ops-runner-smoke/other");
  console.log("moveFile(child-renamed -> other)...");
  await drive.moveFile(deps, childId, otherId);

  console.log("final listChildren('other'):", (await drive.listChildren(deps, otherId)).map((f) => f.name));
  console.log("SMOKE OK");
}

main().catch((err) => {
  console.error("SMOKE FAILED:", err);
  process.exit(1);
});
```

- [ ] **Step 2: Typecheck**

Run: `cd ops-runner && npm run typecheck`
Expected: clean.

- [ ] **Step 3: Verify it fails cleanly when unconfigured**

Run (with the env vars unset):
```bash
cd ops-runner && env -u GOOGLE_SERVICE_ACCOUNT_KEY -u GOOGLE_SHARED_DRIVE_ID npx tsx src/scripts/google-drive-smoke.ts; echo "exit=$?"
```
Expected: prints `SMOKE FAILED: Error: Set GOOGLE_SERVICE_ACCOUNT_KEY and GOOGLE_SHARED_DRIVE_ID first.` and `exit=1`. (Do NOT run it against real Drive here — that needs the real credentials the operator supplies later.)

- [ ] **Step 4: Commit**

```bash
cd ops-runner && git add src/scripts/google-drive-smoke.ts
git commit -m "chore(ops-runner): Google Drive smoke-test script

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 5: Documentation

**Files:**
- Create: `docs/architecture/google-workspace.md`
- Modify: `docs/README.md:17` (add a table row)
- Modify: `deploy.md` (add env vars + SA-sharing setup step)
- Modify: `docs/superpowers/specs/2026-07-02-ops-runner-google-workspace-drive-design.md` (flip Status to Complete)

**Interfaces:** none (docs only).

- [ ] **Step 1: Write the architecture doc**

Create `docs/architecture/google-workspace.md`:
```markdown
# Google Workspace (Drive) — ops-runner

**Status:** Active (Phase 1: Drive folders + organize)

How ops-runner connects to Google Workspace and manages Google Drive. Phase 1 covers
folder create/find/ensure-path and list/get/move/rename in a **Shared Drive**.

## Design pillars

- **One reusable auth core, many tools.** `services/googleWorkspace/` owns a single
  memoized `GoogleAuth` (mirrors `services/supabase.ts`) built from a base64
  service-account key + a scope registry (`scopes.ts`). Every future Google tool
  (Sheets, Docs) reuses it unchanged — add a scope, add a client factory.
- **Injected deps for testable operations.** Drive ops (`services/googleDrive/`) are
  pure functions taking an injected `drive` client (mirrors `services/resend/`), so
  they unit-test without network.
- **Shared Drive, not the SA's own storage.** A service account has no usable Drive
  storage; files created in a *My Drive* folder fail with "storage quota exceeded".
  Files live in an org-owned **Shared Drive** the SA is a Content Manager of; every
  call passes `supportsAllDrives` (+ `corpora:'drive'`/`driveId` for list/search).
- **Environment-gated writes via config.** Staging and prod point at **different**
  `GOOGLE_SHARED_DRIVE_ID`s (like separate Supabase projects), so staging never writes
  into a prod drive.

## Key considerations

- **Credential:** service-account JSON key, base64-encoded into
  `GOOGLE_SERVICE_ACCOUNT_KEY` (never a committed `keyFile`). `google-auth-library`
  (bundled in `googleapis`) handles token minting + refresh.
- **No domain-wide delegation:** access is granted by adding the SA `client_email` to
  the Shared Drive.
- **Deferred:** file upload/update/delete, HTTP routes, background jobs, other Google
  APIs — the surface is designed so each is additive.

## Core components + files

| Component | Files |
|-----------|-------|
| Auth core (singleton) | `ops-runner/src/services/googleWorkspace/{scopes,auth,index}.ts` |
| Drive client + ops | `ops-runner/src/services/googleDrive/{client,index,types}.ts` |
| Smoke test | `ops-runner/src/scripts/google-drive-smoke.ts` |
| Config | `ops-runner/src/config.ts` (`googleServiceAccountKey`, `googleSharedDriveId`) |

## Flow

```mermaid
flowchart LR
  A[ops-runner code] --> B[getGoogleAuth&#40;&#41; singleton]
  B -->|SA key + scopes| C[GoogleAuth / google-auth-library]
  A --> D[getDriveClient&#40;auth&#41;]
  D --> E[drive_v3.Drive]
  A --> F[Drive ops&#58; createFolder / ensureFolderPath / list / move / rename]
  F -->|DriveDeps &#123;drive, sharedDriveId&#125;| E
  E -->|supportsAllDrives + driveId| G[(Shared Drive)]
```

## Trade-offs & weaknesses

- **Strength:** one auth seam for all Google tools; ops are network-free testable.
- **Weakness:** operations are synchronous service calls with no durable status yet
  (no `background_jobs` record) — fine until a caller needs async/retryable Drive work,
  at which point wrap them in `defineBackgroundJob`.
- **Weakness:** `googleapis` is a large dependency (isolated to ops-runner).

## Feedback & improvements

- When file upload lands, keep it on the Shared Drive to avoid the SA quota wall.
- Add HTTP routes / a background job when the first real consumer appears.
- See `docs/tech-debt.md` for any deferred items logged during implementation.
```

- [ ] **Step 2: Register the doc in the index**

In `docs/README.md`, add this row to the "Feature sets" table (after the `resend-contact-sync.md` row):
```markdown
| [google-workspace.md](google-workspace.md) | ops-runner ↔ Google Workspace: reusable `googleWorkspace` auth singleton (SA key + scope registry) + `googleDrive` service (folder + organize ops) over a Shared Drive | Active (Phase 1) |
```

- [ ] **Step 3: Add deploy/env documentation**

In `deploy.md`, in the ops-runner environment-variables section, add:
```markdown
- `GOOGLE_SERVICE_ACCOUNT_KEY` — base64-encoded service-account JSON key. Create a
  service account in Google Cloud Console, enable the **Google Drive API**, download a
  JSON key, then `base64 -w0 key.json`. Staging and prod may share the same SA.
- `GOOGLE_SHARED_DRIVE_ID` — the Shared Drive id (URL segment after `/folders/`).
  **Setup:** create/choose the team Shared Drive, add the SA `client_email`
  (`...@...iam.gserviceaccount.com`) as **Content Manager**. **Staging and prod MUST
  use different Shared Drive ids** so staging never writes into the prod drive.
```
(If `deploy.md` has no ops-runner env-var list yet, add a short "ops-runner: Google Workspace" subsection under the ops-runner deployment section with the two bullets above.)

- [ ] **Step 4: Flip the spec status**

In `docs/superpowers/specs/2026-07-02-ops-runner-google-workspace-drive-design.md`, change the header line `**Status:** Planned` to `**Status:** Complete`.

- [ ] **Step 5: Commit**

```bash
cd "/mnt/files/Projects/dLogos Worktrees/campaign-ops"
git add docs/architecture/google-workspace.md docs/README.md deploy.md docs/superpowers/specs/2026-07-02-ops-runner-google-workspace-drive-design.md
git commit -m "docs: Google Workspace (Drive) architecture doc + deploy env + index

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Self-Review

**Spec coverage:**
- Auth core (singleton, scopes, isGoogleConfigured, throw) → Task 2. ✅
- Drive ops (create/find/ensureFolderPath/list/get/move/rename, Shared-Drive params) → Task 3. ✅
- Base64 SA key from env, no committed key → Tasks 1–2. ✅
- Shared Drive target + env isolation → Tasks 1 (config/.env), 5 (deploy.md). ✅
- Smoke script → Task 4. ✅
- `googleapis` dependency → Task 1. ✅
- Tests, no network → Tasks 1–3. ✅
- Architecture doc + index + deploy.md + spec status → Task 5. ✅
- Deferred (upload/delete, routes, jobs, other APIs) → documented as non-goals, not implemented. ✅

**Placeholder scan:** No TBD/TODO; every code + command step has concrete content.

**Type consistency:** `DriveDeps`/`DriveFile` defined in Task 3 `types.ts` and used identically across ops and the script. `GoogleAuthClient` defined in Task 2 `index.ts`, consumed by Task 3 `client.ts`. `parseServiceAccountKey`, `isGoogleConfigured`, `getGoogleAuth`, `getDriveClient` names consistent across tasks and tests. Config fields `googleServiceAccountKey`/`googleSharedDriveId` consistent across config, auth core, and script.
```
