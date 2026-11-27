import {
  LOCAL_PLEDGE_TTL_MS,
  clearLocalPledge,
  localPledgeStorageKey,
  readLocalPledgeCents,
  writeLocalPledge,
} from "../localPledge";

const PODCAST = "podcast-1";
const NOMINEE = "nominee-1";

describe("localPledge", () => {
  beforeEach(() => {
    window.localStorage.clear();
    jest.restoreAllMocks();
  });

  it("round-trips an amount through the one reader", () => {
    writeLocalPledge(PODCAST, NOMINEE, 2500);
    expect(readLocalPledgeCents(PODCAST, NOMINEE)).toBe(2500);
  });

  /**
   * The correction of the boost original, and the reason this module exists as its own file.
   * `readLocalBoostCents` builds two HANDLE-form keys, while `ChangeOrgChipInStep` writes an
   * ID-keyed entry that reader cannot construct -- so a real paid boost made through the
   * engage chip-in reads $0 and the boosted card never appears, which is the exact failure
   * that reader's docblock claims to have fixed. There is ONE key form here, it is the
   * profile id, and every reader and writer goes through these functions.
   */
  it("has exactly one key form, built from the profile id", () => {
    expect(localPledgeStorageKey(PODCAST, NOMINEE)).toBe("dlogos.pledge.podcast-1.nominee-1");
    writeLocalPledge(PODCAST, NOMINEE, 1000);
    const keys = Object.keys(window.localStorage);
    expect(keys).toEqual(["dlogos.pledge.podcast-1.nominee-1"]);
  });

  it("keeps pledges on different nominations apart", () => {
    writeLocalPledge(PODCAST, NOMINEE, 2500);
    writeLocalPledge(PODCAST, "nominee-2", 700);
    expect(readLocalPledgeCents(PODCAST, NOMINEE)).toBe(2500);
    expect(readLocalPledgeCents(PODCAST, "nominee-2")).toBe(700);
    expect(readLocalPledgeCents("podcast-2", NOMINEE)).toBe(0);
  });

  /**
   * The second correction. The boost mirror has NO TTL: one writer stamps `t: Date.now()`
   * and nothing reads it, so a mirror can outlive the thing it describes indefinitely -- a
   * revoked pledge would keep rendering "you pledged $X" until the browser is cleared. The
   * mirror only has to bridge the webhook lag, so it expires.
   */
  it("expires, so a stale mirror cannot outlive the pledge it describes", () => {
    const now = 1_700_000_000_000;
    jest.spyOn(Date, "now").mockReturnValue(now);
    writeLocalPledge(PODCAST, NOMINEE, 2500);
    expect(readLocalPledgeCents(PODCAST, NOMINEE)).toBe(2500);

    jest.spyOn(Date, "now").mockReturnValue(now + LOCAL_PLEDGE_TTL_MS - 1);
    expect(readLocalPledgeCents(PODCAST, NOMINEE)).toBe(2500);

    jest.spyOn(Date, "now").mockReturnValue(now + LOCAL_PLEDGE_TTL_MS + 1);
    expect(readLocalPledgeCents(PODCAST, NOMINEE)).toBe(0);
  });

  it("drops the expired entry rather than leaving it to be re-read", () => {
    const now = 1_700_000_000_000;
    jest.spyOn(Date, "now").mockReturnValue(now);
    writeLocalPledge(PODCAST, NOMINEE, 2500);

    jest.spyOn(Date, "now").mockReturnValue(now + LOCAL_PLEDGE_TTL_MS + 1);
    readLocalPledgeCents(PODCAST, NOMINEE);
    expect(window.localStorage.getItem(localPledgeStorageKey(PODCAST, NOMINEE))).toBeNull();
  });

  /**
   * A mirror written without a timestamp cannot be aged, and treating it as fresh forever is
   * the boost behaviour this module rejects. It reads as absent.
   */
  it("treats an entry with no timestamp as expired", () => {
    window.localStorage.setItem(
      localPledgeStorageKey(PODCAST, NOMINEE),
      JSON.stringify({ amount_cents: 2500 })
    );
    expect(readLocalPledgeCents(PODCAST, NOMINEE)).toBe(0);
  });

  it("survives malformed and hostile values", () => {
    window.localStorage.setItem(localPledgeStorageKey(PODCAST, NOMINEE), "not json");
    expect(readLocalPledgeCents(PODCAST, NOMINEE)).toBe(0);

    window.localStorage.setItem(
      localPledgeStorageKey(PODCAST, NOMINEE),
      JSON.stringify({ amount_cents: "2500", t: Date.now() })
    );
    expect(readLocalPledgeCents(PODCAST, NOMINEE)).toBe(0);

    window.localStorage.setItem(
      localPledgeStorageKey(PODCAST, NOMINEE),
      JSON.stringify({ amount_cents: -100, t: Date.now() })
    );
    expect(readLocalPledgeCents(PODCAST, NOMINEE)).toBe(0);
  });

  it("returns 0 rather than throwing when either identifier is missing", () => {
    expect(readLocalPledgeCents(undefined, NOMINEE)).toBe(0);
    expect(readLocalPledgeCents(PODCAST, null)).toBe(0);
    // And a write with no identity is a no-op, not a key literally named "undefined".
    writeLocalPledge(undefined, NOMINEE, 2500);
    expect(Object.keys(window.localStorage)).toEqual([]);
  });

  it("clears on revocation, because the mirror must not outlive the pledge", () => {
    writeLocalPledge(PODCAST, NOMINEE, 2500);
    clearLocalPledge(PODCAST, NOMINEE);
    expect(readLocalPledgeCents(PODCAST, NOMINEE)).toBe(0);
  });

  it("does not write a zero or negative amount", () => {
    writeLocalPledge(PODCAST, NOMINEE, 0);
    expect(Object.keys(window.localStorage)).toEqual([]);
  });

  it("survives a storage that throws (private mode, quota)", () => {
    const setItem = jest.spyOn(window.localStorage.__proto__, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    expect(() => writeLocalPledge(PODCAST, NOMINEE, 2500)).not.toThrow();
    setItem.mockRestore();

    jest.spyOn(window.localStorage.__proto__, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    expect(readLocalPledgeCents(PODCAST, NOMINEE)).toBe(0);
  });
});
