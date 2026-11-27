/**
 * Inside the Next server, a demo query resolves after a macrotask, like a real network call, so
 * Cache Components treats it as I/O (a dynamic hole) rather than synchronous work during
 * prerender. Elsewhere (jest) it stays synchronous.
 */
export function demoIo(): Promise<void> {
  if (!process.env.NEXT_RUNTIME) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, 0));
}
