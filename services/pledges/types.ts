/** Who performs a backer's write on a pledge, and from where (the consent row records both). */
export interface PledgeWriteContext {
  profileId: string;
  pledgeId: string;
  ipAddress: string | null;
  userAgent: string | null;
}
