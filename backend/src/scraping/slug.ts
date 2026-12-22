/**
 * A URL slug from a name: lowercase ASCII words joined by "-". Accents are dropped
 * (Cézanne → cezanne); a name with no Latin letters (北斎) gives the fallback.
 */
export function slugify(name: string, fallback = ''): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[æÆ]/g, 'ae')
    .replace(/[øØ]/g, 'o')
    .replace(/[łŁ]/g, 'l')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
  return slug || fallback;
}

/** The slug, then one made distinct by the source record, then by a random tail. */
export function candidateSlugs(
  base: string,
  record: { source: string; externalId: string },
): string[] {
  const distinct = slugify(`${record.source}-${record.externalId}`).slice(-24);
  return [
    base,
    `${base}-${distinct}`,
    `${base}-${Math.random().toString(36).slice(2, 8)}`,
  ];
}
