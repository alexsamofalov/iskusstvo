/**
 * Bot firewalls in front of museum and archive servers. Their 403 means "blocked for now"
 * (too many requests from this client), not "forbidden": the client should keep off the host
 * for a while and come back, not give up.
 */

/** How long every worker keeps off a host whose firewall blocked us (no time is given). */
export const BLOCKED_PAUSE_MS = 15 * 60_000;

/**
 * Whether a response came through a bot firewall: Cloudflare (the Art Institute of Chicago)
 * or Imperva (the Met).
 * @param header a response header by lower-case name
 */
export function behindFirewall(
  header: (name: string) => string | null | undefined,
): boolean {
  return (
    header('server')?.toLowerCase() === 'cloudflare' ||
    header('x-cdn')?.toLowerCase() === 'imperva' ||
    !!header('x-iinfo')
  );
}
