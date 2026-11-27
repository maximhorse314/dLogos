/**
 * Standard API response format
 * @template T - The type of data returned by the API
 */
export type ApiResponse<T = any> = {
  /** Whether the request was successful */
  success: boolean;
  
  /** The data returned by the API (optional) */
  data?: T;
  
  /** Error message if the request failed (optional) */
  error?: string;
  
  /** Additional message for the response (optional) */
  message?: string;
}; 

/**
 * The full envelope `ok` / `toEnvelope` return (lib/guard/envelope.ts): every key on every path,
 * `null` when empty, `error` a registry code (lib/errors/registry.ts), `message` for the user.
 * Server Actions and kept routes on `guard` + `callService` return this; clients branch on `success`.
 */
export type Envelope<T> =
  | { success: true; data: T; message?: string; error: null }
  | { success: false; data: null; message: string; error: string };
