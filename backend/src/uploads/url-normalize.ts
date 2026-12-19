export const MAX_URL_LENGTH = 2048;

export class InvalidSourceUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidSourceUrlError';
  }
}

/**
 * Canonical form of a source URL, used as the dedup key (`original_url` is UNIQUE).
 * WHATWG URL parsing already lowercases scheme/host, punycodes IDN hosts, drops default ports
 * and normalizes the path's percent-encoding; we additionally drop the fragment (never sent
 * to the server) and credentials (never stored).
 * The query string is kept: it often identifies the image (e.g. CDN resizing params).
 */
export function normalizeSourceUrl(input: string): string {
  const trimmed = input.trim();
  if (trimmed.length === 0) throw new InvalidSourceUrlError('URL is empty');
  if (trimmed.length > MAX_URL_LENGTH) {
    throw new InvalidSourceUrlError(
      `URL is longer than ${MAX_URL_LENGTH} characters`,
    );
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new InvalidSourceUrlError('URL is not valid');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new InvalidSourceUrlError('Only http and https URLs are allowed');
  }
  if (url.username || url.password) {
    throw new InvalidSourceUrlError('URLs with credentials are not allowed');
  }
  if (!url.hostname) throw new InvalidSourceUrlError('URL has no host');

  url.hash = '';
  // A trailing dot is the same DNS name ("example.com." === "example.com").
  if (url.hostname.endsWith('.')) url.hostname = url.hostname.slice(0, -1);

  const normalized = url.toString();
  if (normalized.length > MAX_URL_LENGTH) {
    throw new InvalidSourceUrlError(
      `URL is longer than ${MAX_URL_LENGTH} characters`,
    );
  }
  return normalized;
}
