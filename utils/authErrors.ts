/**
 * An auth-flow error whose message is written for the end user (e.g. "You can only update
 * your own profile"). API catch blocks relay `.message` only for this class; any other
 * thrown error (DB/driver text) is logged and replaced with a generic message.
 */
export class AuthUserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthUserError";
  }
}
