/** World regions for the painter list's quotas, by ISO 3166-1 alpha-2 country code. */
export const REGIONS = {
  'western-europe':
    'AD AT BE CH DE DK ES FI FR GB GI GR IE IS IT LI LU MC MT NL NO PT SE SM VA',
  'eastern-europe':
    'AL AM AZ BA BG BY CY CZ EE GE HR HU LT LV MD ME MK PL RO RS RU SI SK SU UA XK',
  'middle-east-north-africa':
    'AE BH DZ EG IL IQ IR JO KW LB LY MA OM PS QA SA SY TN TR YE',
  'sub-saharan-africa':
    'AO BF BI BJ BW CD CF CG CI CM CV DJ ER ET GA GH GM GN GQ GW KE KM LR LS MG ML MR MU MW MZ NA NE NG RW SC SD SL SN SO SS ST SZ TD TG TZ UG ZA ZM ZW',
  'central-asia': 'KG KZ TJ TM UZ',
  'south-asia': 'AF BD BT IN LK MV NP PK',
  'east-asia': 'CN HK JP KP KR MN MO TW',
  'southeast-asia-oceania': 'AU BN FJ ID KH LA MM MY NZ PG PH SG TH TL VN',
  'north-america': 'CA US',
  'latin-america':
    'AR BB BO BR BS BZ CL CO CR CU DO EC GT GY HN HT JM MX NI PA PE PR PY SR SV TT UY VE',
} as const;

export type Region = keyof typeof REGIONS | 'unknown';

const BY_ISO = new Map<string, Region>(
  Object.entries(REGIONS).flatMap(([region, codes]) =>
    codes.split(' ').map((iso) => [iso, region as Region]),
  ),
);

export function regionOf(iso: string | undefined): Region {
  return (iso && BY_ISO.get(iso.toUpperCase())) || 'unknown';
}

/**
 * Places kept for each region in a list of 1000 (scaled for other sizes), so the list is not
 * only Western Europe: Wikidata ranks Western painters far higher. The rest of the list is the
 * global ranking; a region with fewer painters gives its places back to it.
 */
export const REGION_QUOTAS: Partial<Record<Region, number>> = {
  'eastern-europe': 110,
  'east-asia': 90,
  'latin-america': 45,
  'north-america': 40,
  'middle-east-north-africa': 30,
  'south-asia': 20,
  'southeast-asia-oceania': 20,
  'sub-saharan-africa': 12,
  'central-asia': 5,
};

/**
 * Least paintings with an image on Wikidata for a painter to count: where Wikidata describes
 * paintings well, a famous name with almost none is famous for something else (Goethe drew).
 * Elsewhere few paintings have items, so one is enough.
 */
export const MIN_WORKS: Partial<Record<Region, number>> & { default: number } =
  {
    'western-europe': 5,
    'north-america': 5,
    'eastern-europe': 3,
    unknown: 5,
    default: 1,
  };
