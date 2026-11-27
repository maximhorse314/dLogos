import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";

// Mock formidable BEFORE importing handler. The handler reads the file via
// fs.readFileSync(filepath); we point that at a tiny fixture buffer.
jest.mock("formidable", () => {
  return jest.fn(() => ({
    parse: (_req: any, cb: (err: unknown, fields: any, files: any) => void) =>
      cb(null, { name: ["Ada Lovelace"] }, {
        file: { filepath: "/tmp/fake.jpg", mimetype: "image/jpeg" },
      }),
  }));
});

jest.mock("fs", () => ({
  readFileSync: jest.fn(() => Buffer.from("fake-bytes")),
  unlink: jest.fn((_p: string, cb: () => void) => cb()),
}));

jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));

jest.mock("@/utils/utils", () => {
  const actual = jest.requireActual("@/utils/utils");
  return {
    ...actual,
    isDLogosEmail: jest.fn(() => true),
    formatTwitterHandle: jest.fn((h: string) => (h.startsWith("@") ? h : `@${h}`)),
  };
});

// The handler resolves its target through this service (slug-or-handle, so it works for
// X-less speakers). It is mocked because the real one hits Supabase directly; without
// this, every test in the file 500s inside the resolver rather than exercising the
// upload flow.
jest.mock("@/admin-legacy/services/nomineeProfileService", () => ({
  resolveNomineeIdentifier: jest.fn(),
}));

jest.mock("@/services/backendAuthService", () => ({
  getBackendSupabaseUser: jest.fn(() =>
    Promise.resolve({ email: "admin@dlogos.xyz" }),
  ),
  createBackendServiceRoleClient: jest.fn(),
}));

import handler from "@/legacy/to-port/api/v2/admin/speakers/[xHandle]/photo";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { resolveNomineeIdentifier } from "@/admin-legacy/services/nomineeProfileService";

// The profile the handler ends up operating on. `slug` matters: it is the storage key.
const CREATED_PROFILE = {
  id: "new-id",
  slug: "newhost-a1b2c3",
  first_name: "Ada Lovelace",
  last_name: null,
  x_handle: "@newhost",
  bio: null,
  image_url: null,
  profile_type: "reserved",
  node_type: "kol",
  x_follower_count: null,
};

// Build a fake profiles table builder.
// The handler calls: .update(payload).filter(col, op, val).select("id")
// which resolves to { data: [...], error }.
function fakeProfilesBuilder(filterData: any[]) {
  const calls: any = { updatePayload: null, insertPayload: null };

  const selectFn = jest.fn(() => Promise.resolve({ data: filterData, error: null }));
  const filterFn = jest.fn(() => ({ select: selectFn }));
  // The handler updates by id via .eq() now that the profile is resolved up front; the
  // older .filter() form is kept so any remaining caller of it still works.
  const eqFn = jest.fn(() => Promise.resolve({ data: filterData, error: null }));
  const updateFn = jest.fn((payload: any) => {
    calls.updatePayload = payload;
    return { filter: filterFn, eq: eqFn, select: selectFn };
  });
  // .insert(payload).select(...).single() -> { data: createdRow }. The handler needs the
  // created row back because the storage key is the profile's SLUG, not its handle.
  const insertFn = jest.fn((payload: any) => {
    calls.insertPayload = payload;
    return {
      select: jest.fn(() => ({
        single: jest.fn(() => Promise.resolve({ data: { ...CREATED_PROFILE, ...payload }, error: null })),
      })),
    };
  });

  return {
    update: updateFn,
    insert: insertFn,
    _calls: calls,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
});

it("inserts a profiles row when no row exists for the handle", async () => {
  (resolveNomineeIdentifier as jest.Mock).mockResolvedValue(null);
  // update().filter().select() returns zero rows → insert path fires
  const profilesBuilder = fakeProfilesBuilder([]);

  // The handler now finds affected nominations by nominee_profile_id (.eq) rather than an
  // ilike on the handle — that is what makes it work for X-less speakers. `ilike` is kept
  // so the shape tolerates either form.
  const nomBuilder = {
    select: jest.fn(() => ({
      eq: jest.fn(() => Promise.resolve({ data: [], error: null })),
      ilike: jest.fn(() => Promise.resolve({ data: [], error: null })),
    })),
  };

  const tableMap: Record<string, any> = {
    profiles: profilesBuilder,
    nomination_signatures: nomBuilder,
  };

  (createBackendServiceRoleClient as jest.Mock).mockReturnValue({
    storage: {
      getBucket: jest.fn(() => Promise.resolve({ data: { name: "speaker-profile-images" } })),
      from: jest.fn(() => ({
        upload: jest.fn(() => Promise.resolve({ error: null })),
        remove: jest.fn(() => Promise.resolve({ error: null })),
      })),
    },
    from: jest.fn((table: string) => tableMap[table]),
  });

  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
    method: "POST",
    query: { xHandle: "newhost" },
    headers: { "content-type": "multipart/form-data; boundary=---" },
  });

  await handler(req, res);

  expect(res._getStatusCode()).toBe(200);
  expect(profilesBuilder._calls.insertPayload).not.toBeNull();
  // The insert creates the identity only. image_url is NOT part of it — the handler
  // uploads first and then updates the row by id, so asserting it here would be
  // asserting the old flow.
  expect(profilesBuilder._calls.insertPayload).toEqual(
    expect.objectContaining({
      x_handle: "@newhost",
      first_name: "Ada Lovelace",
      profile_type: "reserved",
      node_type: "kol",
    }),
  );
  expect(profilesBuilder._calls.insertPayload).not.toHaveProperty("image_url");
  // The stored object is keyed on the profile SLUG, not the handle — every profile has a
  // slug, including X-less speakers, which is the whole reason the resolver was adopted.
  expect(profilesBuilder._calls.updatePayload).toEqual(
    expect.objectContaining({
      image_url: expect.stringContaining(`/storage/v1/object/public/speaker-profile-images/${CREATED_PROFILE.slug}.`),
    }),
  );
});

it("does not insert when profiles already has a row", async () => {
  // The resolver finding a profile is now what decides insert-vs-update (it used to be
  // the result of update().filter().select()).
  (resolveNomineeIdentifier as jest.Mock).mockResolvedValue({
    ...CREATED_PROFILE,
    id: "existing-id",
    slug: "existinghost-9z8y7x",
    x_handle: "@existinghost",
  });
  const profilesBuilder = fakeProfilesBuilder([{ id: "existing-id" }]);

  // The handler now finds affected nominations by nominee_profile_id (.eq) rather than an
  // ilike on the handle — that is what makes it work for X-less speakers. `ilike` is kept
  // so the shape tolerates either form.
  const nomBuilder = {
    select: jest.fn(() => ({
      eq: jest.fn(() => Promise.resolve({ data: [], error: null })),
      ilike: jest.fn(() => Promise.resolve({ data: [], error: null })),
    })),
  };

  const tableMap: Record<string, any> = {
    profiles: profilesBuilder,
    nomination_signatures: nomBuilder,
  };

  (createBackendServiceRoleClient as jest.Mock).mockReturnValue({
    storage: {
      getBucket: jest.fn(() => Promise.resolve({ data: { name: "speaker-profile-images" } })),
      from: jest.fn(() => ({
        upload: jest.fn(() => Promise.resolve({ error: null })),
        remove: jest.fn(() => Promise.resolve({ error: null })),
      })),
    },
    from: jest.fn((table: string) => tableMap[table]),
  });

  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
    method: "POST",
    query: { xHandle: "existinghost" },
    headers: { "content-type": "multipart/form-data; boundary=---" },
  });

  await handler(req, res);

  expect(res._getStatusCode()).toBe(200);
  expect(profilesBuilder._calls.insertPayload).toBeNull();
});
