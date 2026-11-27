# ops-runner ↔ Google Workspace (Drive) — Design

**Status:** Planned
**Date:** 2026-07-02
**Owner:** Arnob
**Architecture doc (to be created with the code):** `docs/architecture/google-workspace.md`

## Summary

Connect the `ops-runner` backend service to **Google Workspace** so it can create and
manage files and folders in **Google Drive**. This phase delivers a reusable
**Google Workspace auth singleton** (the foundation every future Google tool —
Sheets, Docs, Calendar — reuses unchanged) plus a **Drive service** implementing
folder + organization operations, and a **smoke-test script** proving the real
connection works. No HTTP routes or background jobs yet — there is no caller; the
task is "set up connections."

## Goals

- One reusable Google auth core in ops-runner usable by any Google API (Drive first).
- A Drive service exposing phase-1 operations: folder create/find/ensure-path and
  list/get/move/rename.
- A local smoke-test script that exercises the real Drive API end-to-end.
- Secrets loaded from the droplet env (never committed), consistent with existing
  ops-runner integrations (supabase, resend, llm).
- Unit tests that run in CI without network access.

## Non-goals (deferred)

- **File upload / update / delete/trash.** Same Drive client, one method each — added
  when a caller needs them. Deliberately out of phase 1.
- **HTTP routes and background jobs.** Added when a concrete consumer exists (the
  service surface is designed so wiring `defineBackgroundJob` + a route later is
  additive).
- **Other Google APIs** (Sheets/Docs/etc.). The auth core is built to support them;
  no client is written for them yet.
- **Domain-wide delegation.** Not needed — the service account is granted access by
  being added to the Shared Drive directly.

## Decisions (locked)

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Auth credential | **Service account (JSON key)** | Headless, no browser/consent flow, no refresh-token expiry. The OAuth2 client id/secret the user also has is **unused**. |
| Key delivery | **Base64-encoded JSON in an env var** (`GOOGLE_SERVICE_ACCOUNT_KEY`) | ops-runner loads all secrets from the droplet env; nothing is committed. Deviates intentionally from Google's `keyFile:` docs snippet. |
| Auth/token mechanics | **`google-auth-library`** (bundled in `googleapis`) via `new google.auth.GoogleAuth({ credentials, scopes })` | Official lib; signs the JWT, exchanges for access tokens, caches, and **auto-refreshes**. No token code of our own. |
| Where files live | **Shared Drive** (org-owned) | A service account has no usable storage of its own; files created in a *My Drive* folder fail with "storage quota exceeded". A Shared Drive owns its files (org storage), so folder + future file ops work. |
| SA access grant | Add the SA `client_email` as **Content Manager** of the Shared Drive | Simplest grant; no admin-console / domain-wide delegation. |
| Phase-1 ops | Folders (create/find/ensure-path) + list/get/move/rename | User-selected scope. Upload/delete deferred. |
| Exposure | **Service surface + smoke-test script** | No caller yet; routes/jobs are additive later. |
| Env isolation | Staging vs prod point at **separate `GOOGLE_SHARED_DRIVE_ID`s** | Same model as separate Supabase projects — staging never writes into a prod drive. Honors the "environment-gated external writes" pillar without a boolean flag. |

## Architecture

Follows existing ops-runner conventions: a **memoized singleton** for the shared
client (mirrors `services/supabase.ts`) + **injected-deps** style for the testable
Drive functions (mirrors `services/resend/`).

```
ops-runner/src/
  config.ts                              # + google fields (see Config)
  services/
    googleWorkspace/                     # reusable auth core (all Google tools)
      scopes.ts                          # GOOGLE_SCOPES registry
      auth.ts                            # build GoogleAuth from base64 SA key + scopes
      index.ts                           # getGoogleAuth() singleton, isGoogleConfigured()
      types.ts                           # credential/deps types
    googleDrive/                         # Drive tool, built on the auth core
      client.ts                          # getDriveClient(auth) -> drive_v3.Drive
      index.ts                           # phase-1 operations (injected drive client)
      types.ts                           # DriveDeps { drive, sharedDriveId }, DriveFile
  scripts/
    google-drive-smoke.ts                # real-API E2E proof
  __tests__/
    googleWorkspaceAuth.test.ts
    googleDrive.test.ts
```

### Component: `services/googleWorkspace/` (auth core)

- **`scopes.ts`** — `export const GOOGLE_SCOPES = ['https://www.googleapis.com/auth/drive']`.
  One canonical list. Adding a future tool extends this array; nothing else changes.
- **`auth.ts`** — decode + construct:
  ```ts
  const json = Buffer.from(config.googleServiceAccountKey, 'base64').toString('utf8');
  const credentials = JSON.parse(json);            // throws on malformed key
  return new google.auth.GoogleAuth({ credentials, scopes: GOOGLE_SCOPES });
  ```
- **`index.ts`**
  - `getGoogleAuth()` — memoized module-level singleton (like `supabase.ts`'s
    `let client`); builds the auth once, reuses it.
  - `isGoogleConfigured()` — `true` iff `GOOGLE_SERVICE_ACCOUNT_KEY` and
    `GOOGLE_SHARED_DRIVE_ID` are present.
  - Calling `getGoogleAuth()` when unconfigured throws a clear
    `"GOOGLE_SERVICE_ACCOUNT_KEY is not set"` (mirrors resend/supabase behavior).
- **`types.ts`** — the parsed-credential shape and any deps interfaces.

### Component: `services/googleDrive/` (Drive tool)

- **`client.ts`** — `getDriveClient(auth) => google.drive({ version: 'v3', auth })`.
- **`types.ts`**
  ```ts
  export interface DriveDeps { drive: drive_v3.Drive; sharedDriveId: string; }
  export interface DriveFile { id: string; name: string; mimeType: string; parents?: string[]; }
  ```
- **`index.ts`** — all functions take `deps: DriveDeps` (injected → mockable). Every
  call includes the Shared-Drive parameters: `supportsAllDrives: true`,
  and for list/search `corpora: 'drive'`, `driveId: deps.sharedDriveId`,
  `includeItemsFromAllDrives: true`.

  Operations:
  - `createFolder(deps, name, parentId?)` — `files.create` with
    `mimeType: 'application/vnd.google-apps.folder'`; parent defaults to the Shared
    Drive root (`deps.sharedDriveId`).
  - `findFolder(deps, name, parentId?)` — `files.list` query
    `name = '<escaped>' and mimeType = 'application/vnd.google-apps.folder' and '<parent>' in parents and trashed = false`.
    Returns the first match or `null`. Names are escaped for the query.
  - `ensureFolderPath(deps, 'a/b/c')` — idempotent: split on `/`, for each segment
    `findFolder` under the running parent (root = Shared Drive root), create if
    missing, descend. Returns the final folder id. Re-running yields the same ids.
  - `listChildren(deps, folderId)` — `files.list` of children (`'<folderId>' in parents and trashed = false`).
  - `getFile(deps, fileId)` — `files.get` metadata (`fields: 'id,name,mimeType,parents'`).
  - `moveFile(deps, fileId, newParentId)` — `files.update` with
    `addParents`/`removeParents` (removeParents fetched via `getFile`).
  - `renameFile(deps, fileId, name)` — `files.update` with `{ name }`.

### Component: `scripts/google-drive-smoke.ts`

Reads config, builds `getGoogleAuth()` + `getDriveClient()`, then runs a real
sequence and logs each result:
`ensureFolderPath('ops-runner-smoke/<subfolder>')` → `listChildren(root)` →
`renameFile` the subfolder → `moveFile` it → final `listChildren`. Idempotent enough
to re-run. Run: `cd ops-runner && npx tsx src/scripts/google-drive-smoke.ts`.

## Config & environment

`ops-runner/src/config.ts` (via the existing `optional()` helper) + `.env.example`:

| Env var | Meaning |
|---------|---------|
| `GOOGLE_SERVICE_ACCOUNT_KEY` | Base64-encoded service-account JSON key. |
| `GOOGLE_SHARED_DRIVE_ID` | The Shared Drive id (from the Shared Drive URL after `/folders/`) the SA is a Content Manager of. |

Both are set in the droplet env file (`~/ops-runner/env`, sourced by `deploy.sh`) —
**not committed**. Staging and prod use **different** `GOOGLE_SHARED_DRIVE_ID`s.

## Dependencies

Add `googleapis` to `ops-runner/package.json` (bundles `google-auth-library`; single
dep). ops-runner-only — the Next app's `tsconfig.json`/`.vercelignore` already exclude
`ops-runner`, so this does not touch the Next bundle.

## Error handling

- Unconfigured (`getGoogleAuth()` with missing env) → throws a clear, non-leaking
  message; `isGoogleConfigured()` lets callers check first.
- Malformed base64 / JSON key → JSON.parse throws; surfaced as a clear config error.
- Drive API errors propagate to the caller (script logs them). When routes/jobs are
  added later they wrap these in the standard `{success,data,error}` envelope /
  `background_jobs` record.

## Testing

Jest, in `ops-runner/src/__tests__/`, **no network**:

- **`googleWorkspaceAuth.test.ts`** — base64→JSON decode produces the credentials;
  `GoogleAuth` constructed with `GOOGLE_SCOPES`; `isGoogleConfigured()` true/false
  cases; unconfigured `getGoogleAuth()` throws.
- **`googleDrive.test.ts`** — inject a mocked `drive_v3.Drive`; assert each operation
  calls the right method with `supportsAllDrives`/`driveId`/`corpora`; `findFolder`
  builds the correct escaped query; `ensureFolderPath` creates missing segments and
  **reuses** existing ones (idempotency: second run creates nothing).

The **smoke script is the manual E2E** against real Drive (needs the two env values).

## Documentation

- Create `docs/architecture/google-workspace.md` (Status: Planned → Complete when the
  code lands) and register it in `docs/README.md` — per the
  architecture-doc SOP. Include a Mermaid diagram (ops-runner → auth core → Drive
  client → Shared Drive) and note the "reusable auth core / add a Google tool"
  pattern.
- `deploy.md`: add the two droplet env vars and the "share the Shared Drive with the
  SA `client_email` as Content Manager" setup step.

## Rollout / setup checklist (operator)

1. Cloud Console: create a **service account**, download its **JSON key**; enable the
   **Google Drive API** on the project.
2. Base64-encode the key → `GOOGLE_SERVICE_ACCOUNT_KEY`.
3. Create/choose the team **Shared Drive**; add the SA `client_email` as **Content
   Manager**; copy its id (URL after `/folders/`) → `GOOGLE_SHARED_DRIVE_ID`.
4. Put both in the droplet env; run the smoke script to verify.

## Risks & mitigations

- **SA storage quota on future file uploads** — mitigated by using a Shared Drive
  (files owned by the org drive, not the SA). Documented so uploads aren't wired to a
  My Drive folder.
- **Large `googleapis` dependency** — acceptable for a backend service; isolated to
  ops-runner.
- **Env drift between staging/prod** — separate Shared Drive ids per environment;
  documented in `deploy.md`.
