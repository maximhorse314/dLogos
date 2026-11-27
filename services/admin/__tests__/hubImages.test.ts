/** @jest-environment node */
/**
 * The hub's custom images, direct to storage (`services/admin/hub/cards.ts`): nomination pages and
 * slots 1-9 only, the grant first, the uploads core does the checking, the slot row follows the
 * confirmed object, and only objects the hub minted are ever removed.
 */
const mint = jest.fn();
const confirm = jest.fn();
jest.mock("@/services/uploads", () => ({
  ...jest.requireActual("@/services/uploads/policies"),
  mintUploads: (...a: unknown[]) => mint(...a),
  confirmUploads: (...a: unknown[]) => confirm(...a),
}));
const requireHubRole = jest.fn(async () => "admin");
jest.mock("../actor", () => ({ ...jest.requireActual("../actor"), requireHubRole: (...a: unknown[]) => requireHubRole(...(a as [])) }));
const remove = jest.fn(async () => ({ error: null }));
jest.mock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: () => ({ storage: { from: () => ({ remove }) } }) }));
const find = jest.fn();
const upsert = jest.fn(async () => ({}));
const del = jest.fn(async () => undefined);
jest.mock("@/services/shareCards", () => ({
  findCustomTemplateRow: (...a: unknown[]) => find(...a),
  upsertCustomTemplateRow: (...a: unknown[]) => upsert(...(a as [])),
  deleteCustomTemplateRow: (...a: unknown[]) => del(...(a as [])),
}));

import { clearHubImage, confirmHubImage, prepareHubImage } from "../hub/cards";
import { UPLOAD_POLICIES } from "@/services/uploads/policies";

const db = {} as never;
const actor = { email: "ops@dlogos.xyz", userId: "11111111-1111-4111-8111-111111111111" };
const ref = { kind: "nomination" as const, podcastId: "p", profileId: "s" };
const SUPABASE = "https://x.supabase.co/storage/v1/object/public/seo-images/";

beforeEach(() => jest.clearAllMocks());

it("signs one staged upload under the hub policy, owned by the admin, after the grant", async () => {
  mint.mockResolvedValueOnce([{ path: "hub/d/a.png", token: "t", signedUrl: "u" }]);
  expect(await prepareHubImage(db, { ref, slot: 3, file: { size: 10, type: "image/png" }, actor })).toEqual({ path: "hub/d/a.png", token: "t", signedUrl: "u" });
  expect(requireHubRole).toHaveBeenCalledWith(db, { actor, podcastId: "p" });
  expect(mint).toHaveBeenCalledWith(UPLOAD_POLICIES.hubImage, { owner: actor.userId, files: [{ size: 10, type: "image/png" }] });
});

it("refuses a podcast page and a slot outside 1-9 before anything is signed", async () => {
  await expect(prepareHubImage(db, { ref: { kind: "podcast", podcastId: "p" }, slot: 3, file: { size: 1, type: "image/png" }, actor })).rejects.toMatchObject({ code: "invalid_input" });
  await expect(prepareHubImage(db, { ref, slot: 10, file: { size: 1, type: "image/png" }, actor })).rejects.toMatchObject({ code: "invalid_input" });
  expect(mint).not.toHaveBeenCalled();
});

it("confirm records the checked object and removes the replaced one only when the hub minted it", async () => {
  confirm.mockResolvedValueOnce([{ path: "hub/d/b.png", url: `${SUPABASE}hub/d/b.png`, mime: "image/png", bytes: 99 }]);
  find.mockResolvedValueOnce({ image_url: `${SUPABASE}share/hub/nomination/p/s/c3.jpg` });
  expect(await confirmHubImage(db, { ref, slot: 3, path: "hub/d/x.png", actor })).toEqual({ slot: 3, imageUrl: `${SUPABASE}hub/d/b.png` });
  expect(upsert).toHaveBeenCalledWith(db, { ref: { kind: "nomination", podcastId: "p", profileId: "s" }, slot: 3, values: { image_url: `${SUPABASE}hub/d/b.png`, bytes: 99, created_by: actor.userId } });
  expect(remove).toHaveBeenCalledWith(["share/hub/nomination/p/s/c3.jpg"]);

  confirm.mockResolvedValueOnce([{ path: "hub/d/c.png", url: `${SUPABASE}hub/d/c.png`, mime: "image/png", bytes: 9 }]);
  find.mockResolvedValueOnce({ image_url: `${SUPABASE}share/guest/legacy.jpg` });
  await confirmHubImage(db, { ref, slot: 3, path: "hub/d/y.png", actor });
  expect(remove).toHaveBeenCalledTimes(1);
});

it("clear deletes the row and the hub's own object", async () => {
  find.mockResolvedValueOnce({ image_url: `${SUPABASE}hub/d/b.png` });
  expect(await clearHubImage(db, { ref, slot: 2, actor })).toEqual({ deleted: true });
  expect(remove).toHaveBeenCalledWith(["hub/d/b.png"]);
  expect(del).toHaveBeenCalled();
});
