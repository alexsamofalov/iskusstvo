import net from 'node:net';
import ipaddr from 'ipaddr.js';

/**
 * True only for addresses on the public internet.
 * Everything else — loopback, RFC 1918 private, link-local (incl. cloud metadata 169.254.169.254),
 * CGNAT, unique-local IPv6, multicast, reserved, documentation ranges — is refused, so a
 * user-supplied URL can't make the server talk to itself or to internal services (SSRF).
 */
export function isPublicAddress(address: string): boolean {
  // net.isIP is strict (no legacy forms such as "1.2.3" or octal/hex octets).
  if (net.isIP(address) === 0) return false;
  let ip = ipaddr.parse(address);
  // ::ffff:10.0.0.1 is really 10.0.0.1
  if (ip.kind() === 'ipv6' && (ip as ipaddr.IPv6).isIPv4MappedAddress()) {
    ip = (ip as ipaddr.IPv6).toIPv4Address();
  }
  return ip.range() === 'unicast';
}
