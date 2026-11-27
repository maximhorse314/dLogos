/**
 * Production `AppShell`'s testnet banner, as server markup: shown on every page
 * of a testnet build (`NEXT_PUBLIC_IS_TESTNET`, build-time), signed in or out.
 */
export function TestnetBanner() {
  if (process.env.NEXT_PUBLIC_IS_TESTNET !== "true") return null;
  return (
    <div className="bg-purple-600 dark:bg-purple-700 text-white text-center py-2 px-4 text-sm font-medium">
      <div className="flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2">
        <span className="flex items-center gap-1">
          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
            <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
          </svg>
          <strong>Testnet Environment:</strong>
        </span>
        <span>This is a testing environment with simulated data and early builds.</span>
        <a
          href="https://dlogos.xyz"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:no-underline font-medium whitespace-nowrap"
        >
          Visit live app at dlogos.xyz →
        </a>
      </div>
    </div>
  );
}
