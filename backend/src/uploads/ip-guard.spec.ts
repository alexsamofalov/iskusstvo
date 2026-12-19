import { isPublicAddress } from './ip-guard.js';

describe('isPublicAddress', () => {
  it.each([
    '8.8.8.8',
    '1.1.1.1',
    '93.184.216.34',
    '151.101.1.69',
    '2606:4700:4700::1111',
    '2a00:1450:4001:82a::200e',
  ])('allows public %s', (ip) => {
    expect(isPublicAddress(ip)).toBe(true);
  });

  it.each([
    ['IPv4 loopback', '127.0.0.1'],
    ['IPv4 loopback range', '127.1.2.3'],
    ['unspecified', '0.0.0.0'],
    ['RFC1918 10/8', '10.0.0.5'],
    ['RFC1918 172.16/12', '172.20.1.1'],
    ['RFC1918 192.168/16', '192.168.1.10'],
    ['link-local / cloud metadata', '169.254.169.254'],
    ['CGNAT', '100.64.0.1'],
    ['multicast', '224.0.0.1'],
    ['broadcast', '255.255.255.255'],
    ['reserved', '240.0.0.1'],
    ['IPv6 loopback', '::1'],
    ['IPv6 unspecified', '::'],
    ['IPv6 link-local', 'fe80::1'],
    ['IPv6 unique-local', 'fd00::1'],
    ['IPv6 multicast', 'ff02::1'],
    ['IPv4-mapped loopback', '::ffff:127.0.0.1'],
    ['IPv4-mapped private', '::ffff:10.0.0.1'],
    ['IPv6 documentation', '2001:db8::1'],
    ['NAT64 embedding private', '64:ff9b::a00:1'],
  ])('blocks %s (%s)', (_name, ip) => {
    expect(isPublicAddress(ip)).toBe(false);
  });

  it('treats IPv4-mapped public addresses as public', () => {
    expect(isPublicAddress('::ffff:8.8.8.8')).toBe(true);
  });

  it.each(['', 'localhost', 'example.com', '999.1.1.1', '1.2.3'])(
    'rejects non-IP %j',
    (value) => {
      expect(isPublicAddress(value)).toBe(false);
    },
  );
});
