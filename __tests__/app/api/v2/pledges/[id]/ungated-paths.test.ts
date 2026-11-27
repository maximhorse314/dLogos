/** @jest-environment node */
import * as fs from "fs";
import * as path from "path";

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..", "..", "..");
const read = (...parts: string[]) => fs.readFileSync(path.join(REPO_ROOT, ...parts), "utf8");

/**
 * PATHS THAT ARE DELIBERATELY NOT GATED by the pledge kill-switches, each of which would be
 * actively harmful if it were. Pinned at the source so a later "gate everything for consistency"
 * pass has to argue with a test. The behaviour half (a backer revokes with every switch off and
 * the pledge is revoked) runs on rows in `services/__tests__/pglite/pledgeUngated.pglite.ts`.
 */
describe("revocation is never gated", () => {
  /**
   * The gate is never consulted for the REVOCATION DECISION. A gate consulted for the receipt is
   * fine (the outbox reads `pledge_communications_enabled`); the revocation itself must not branch
   * on a switch, no matter how many switches something it calls happens to read.
   */
  it("has no gate branch of its own in the source", () => {
    // The dashboard's action and the parked route (legacy/to-port) share one implementation.
    const source = [read("services", "pledges", "revokePledge.ts"), read("legacy", "to-port", "api", "v2", "pledges", "[id]", "cancel-later.ts")].join("\n");
    expect(source).not.toContain("getPledgeGating");
    expect(source).not.toContain("ownPledgeForWrite");
    expect(source).not.toContain("pledge_saving_disabled");
    expect(source).not.toContain("pledge_charging_disabled");
  });
});

/**
 * A refund is money going OUT, back to the backer. A pause exists to stop money being taken, not
 * to trap money already taken: gating refunds would tell a fan who asked for their money back to
 * wait because the system is paused, the same trap as gating revocation.
 */
describe("refunds are never gated", () => {
  const refundPath = path.join(REPO_ROOT, "legacy", "to-port", "api", "v2", "admin", "pledges", "[id]", "refund.ts");

  it("the refund route exists where this test expects it (guard against a silent skip)", () => {
    expect(fs.existsSync(refundPath)).toBe(true);
  });

  it("does not import the pledge gating resolver", () => {
    const source = fs.readFileSync(refundPath, "utf-8");
    expect(source).not.toContain("pledgeGating");
    expect(source).not.toContain("getPledgeGating");
  });
});

/**
 * I2b. THE BENEFICIARY WRITES AND READS ARE NOT GATED. The admin write is how a nomination becomes
 * able to accept pledges at all: gating it on the saving switch would mean the configuration that
 * has to exist BEFORE pledging is unpaused cannot be done WHILE it is paused (a deadlock). The
 * public read gates nobody: it is how the flow knows to show its not-accepting-pledges state.
 */
describe("the beneficiary paths are never gated", () => {
  const files = [
    ["the admin write (Admin Hub)", path.join(REPO_ROOT, "services", "pledges", "beneficiaryAdmin.ts")],
    ["the parked admin route", path.join(REPO_ROOT, "legacy", "to-port", "api", "v2", "admin", "pledges", "beneficiaries", "index.ts")],
    ["the parked public read", path.join(REPO_ROOT, "legacy", "to-port", "api", "v2", "podcasts", "[id]", "beneficiary.ts")],
    // The nominate flow's pledge step reads through this service.
    ["the public read's service", path.join(REPO_ROOT, "services", "pledges", "beneficiary.ts")],
  ] as const;

  it.each(files)("%s exists where this test expects it (guard against a silent skip)", (_label, file) => {
    expect(fs.existsSync(file)).toBe(true);
  });

  // The Admin Hub service reads the global default only to SHOW which switch a show follows; its writes never branch on a switch.
  it.each(files.filter(([label]) => !label.includes("Admin Hub")))("%s does not consult the pledge gating switches", (_label, file) => {
    const source = fs.readFileSync(file, "utf-8");
    expect(source).not.toContain("getPledgeGating");
    expect(source).not.toContain("readPledgeGating");
  });

  // The reasoning lives at the code too, so somebody reading the file learns it there.
  it.each(files)("%s records why it is ungated in a comment", (_label, file) => {
    expect(fs.readFileSync(file, "utf-8")).toMatch(/NOT GATED|ungated/i);
  });
});

/**
 * The Stripe webhook is not gated either. It does not initiate anything: it reports what already
 * happened at Stripe. Refusing a webhook while a switch is off would drop the record of a real
 * charge and leave a fan charged with the pledge stuck pending, the exact failure the pause is
 * meant to prevent.
 */
describe("the Stripe webhook is never gated", () => {
  const dir = path.join(REPO_ROOT, "services", "pledges", "webhook");
  const files = [path.join(REPO_ROOT, "app", "api", "v2", "stripe", "webhook", "route.ts"), ...fs.readdirSync(dir).map((name) => path.join(dir, name))];

  it("the route and its handlers exist where this test expects them (guard against a silent skip)", () => {
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) expect(fs.existsSync(file)).toBe(true);
  });

  it.each(files.map((file) => [path.relative(REPO_ROOT, file)]))("%s does not consult the pledge gating switches", (file) => {
    const source = read(file);
    expect(source).not.toContain("getPledgeGating");
    expect(source).not.toContain("readPledgeGating");
  });
});
