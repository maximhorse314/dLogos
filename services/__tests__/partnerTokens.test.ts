import crypto from "crypto";
import { mintPartnerToken, hashPartnerToken, PARTNER_TOKEN_PREFIX } from "@/services/partnerTokens";

// The token auth and the request ledger run on PGlite: services/__tests__/pglite/partnerApi.pglite.ts.
describe("mintPartnerToken", () => {
  it("mints a prefixed token whose sha256 hash is what gets stored", () => {
    const { token, tokenHash, tokenPrefix } = mintPartnerToken();
    expect(token.startsWith(PARTNER_TOKEN_PREFIX)).toBe(true);
    expect(token).toHaveLength(PARTNER_TOKEN_PREFIX.length + 48);
    expect(tokenHash).toBe(
      crypto.createHash("sha256").update(token).digest("hex")
    );
    expect(hashPartnerToken(token)).toBe(tokenHash);
    expect(token.startsWith(tokenPrefix)).toBe(true);
    // The prefix must not be enough to reconstruct the token.
    expect(tokenPrefix.length).toBeLessThan(token.length / 3);
  });

  it("mints unique tokens", () => {
    expect(mintPartnerToken().token).not.toBe(mintPartnerToken().token);
  });
});
