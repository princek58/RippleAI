/**
 * tokenFromHash - Utility for extracting single-use auth tokens from location.hash.
 *
 * Rules:
 * 1. Reads token ONLY from location.hash (#token=<64 hex>).
 * 2. Immediately strips the fragment from the address bar using history.replaceState
 *    so the token is never kept in browser history, bookmarks, or screenshot URLs.
 * 3. Returns the 64-character hex string if valid, or null if missing or malformed.
 * 4. Never logs the token or includes it in any query string or error text.
 */
export function extractAndStripTokenFromHash(
  hash: string = typeof window !== 'undefined' ? window.location.hash : '',
  replaceHistory?: (state: any, title: string, url: string) => void
): string | null {
  if (!hash) return null;

  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!raw) return null;

  // Supports #token=<val> or query-string-like fragment #token=<val>&...
  const params = new URLSearchParams(raw);
  const token = params.get('token');

  if (!token) return null;

  // Strict 64-character hexadecimal check
  if (!/^[a-f0-9]{64}$/i.test(token)) {
    return null;
  }

  // Strip fragment immediately from address bar
  if (typeof window !== 'undefined') {
    try {
      const replacer =
        replaceHistory ||
        (typeof window.history?.replaceState === 'function'
          ? window.history.replaceState.bind(window.history)
          : undefined);

      if (replacer) {
        const cleanUrl = window.location.pathname + window.location.search;
        replacer(null, '', cleanUrl);
      }
    } catch {
      // Ignore security errors in restricted sandbox environments
    }
  }

  return token.toLowerCase();
}
