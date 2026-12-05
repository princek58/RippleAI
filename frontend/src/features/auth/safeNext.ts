/**
 * safeNext - Open redirect prevention utility for authentication redirects.
 * Ensures the target 'next' path is strictly an internal application path
 * starting with '/app' and never a protocol-relative '//', backslash escape '/\',
 * or absolute scheme ('https:', 'javascript:', etc.).
 */
export function safeNext(
  nextParam: string | null | undefined,
  fallback = '/app/projects'
): string {
  if (!nextParam || typeof nextParam !== 'string') {
    return fallback;
  }

  const trimmed = nextParam.trim();
  if (!trimmed) {
    return fallback;
  }

  // Reject protocol-relative URLs (e.g. "//evil.example")
  if (trimmed.startsWith('//')) {
    return fallback;
  }

  // Reject backslash path separator bypasses (e.g. "/\evil.example")
  if (trimmed.startsWith('/\\') || trimmed.includes('\\')) {
    return fallback;
  }

  // Reject explicit URI schemes (e.g. "https:", "http:", "javascript:", "data:")
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return fallback;
  }

  // Must strictly begin with "/app" (e.g. "/app/projects", "/app/overview", "/app")
  // and next character must be end of string, slash, query, or hash
  if (!trimmed.startsWith('/app')) {
    return fallback;
  }

  const remainder = trimmed.slice(4);
  if (remainder.length > 0 && remainder[0] !== '/' && remainder[0] !== '?' && remainder[0] !== '#') {
    return fallback;
  }

  return trimmed;
}
