const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True when `value` is a UUID. Used to distinguish real profiles.id values
 *  from look-alike identity fields — some engage speaker objects carry a
 *  handle in `id` (e.g. the V3 leaderboard share context). */
export function isUuid(value: string | null | undefined): value is string {
  return !!value && UUID_REGEX.test(value);
}
