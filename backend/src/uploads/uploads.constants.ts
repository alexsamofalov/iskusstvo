/**
 * Cache header of every public file. Public keys are versioned by content (`….1a2b3c4d.ext`),
 * so a file never changes under its URL and can be cached for a year.
 */
export const PUBLIC_CACHE_CONTROL = 'public, max-age=31536000, immutable';
