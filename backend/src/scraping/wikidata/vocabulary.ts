/**
 * What counts as a painting: painting, hanging scroll, handscroll, miniature, album leaf, icon.
 * East Asian and Persian works are rarely typed "painting". Prints (woodblock, woodcut or any
 * other) are left out: the catalog holds paintings only.
 */
export const ARTWORK_TYPES = [
  'Q3305213',
  'Q2188827',
  'Q5647631',
  'Q282129',
  'Q28104579',
  'Q132137',
];

/** Painting ids in the museum sources, as Wikidata keeps them on a painting's item. */
export const MUSEUM_ID_PROPERTIES = {
  met: 'P3634',
  // No longer a source, but Wikidata records still merge into the AIC paintings we have.
  artic: 'P4610',
  cleveland: 'P11110',
  nga: 'P4683',
  rijksmuseum: 'P13234',
} as const;

/** Length units of a dimension claim, as centimetres per unit. */
export const LENGTH_UNITS: Record<string, number> = {
  Q174728: 1, // centimetre
  Q174789: 0.1, // millimetre
  Q11573: 100, // metre
  Q218593: 2.54, // inch
};

/** "applies to part: painting surface": the support among a painting's materials. */
export const PAINTING_SURFACE = 'Q861259';
/**
 * What a painting is painted on, by English name: the support when Wikidata doesn't mark one
 * as the painting surface ("oil paint, wood, canvas" is oil on wood and canvas).
 */
export const SUPPORT_NAMES =
  /^(?:(?:oak|poplar|lime|walnut|pine|wood(?:en)?|copper|tin|zinc|ivory)\s+)?(?:canvas|wood|panel|board|paper|paperboard|cardboard|copper|silk|linen|parchment|vellum|ivory|plaster|slate|marble|tin|zinc|hardboard|masonite|textile|cotton|jute)(?:\s+panel)?$/i;

/** "sourcing circumstances: circa". */
export const CIRCA = 'Q5727902';
/** "private collection": not a museum. */
export const PRIVATE_COLLECTION = 'Q768717';
