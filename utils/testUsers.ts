/** Internal dLogos accounts, kept out of analytics on both the client and the server. */
export function isTestUser(email?: string | null): boolean {
  return !!email && email.endsWith("@dlogos.xyz");
}
