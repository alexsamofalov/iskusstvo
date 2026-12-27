import {
  ENRICHMENT_KINDS,
  type EnrichmentKind,
} from '../enrichment/enrichment.schemas.js';
import type { EnrichmentStatus } from '../enrichment/enrichment.service.js';

export const ENRICH_USAGE = `Usage:
  cli enrich:status                     what is left to enrich, as JSON
  cli enrich:prompt <kind>  the instructions a Claude run starts with (scripts/enrich.sh)
  cli enrich:unskip <kind>  offer the skipped ones again
Kinds: ${ENRICHMENT_KINDS.join(', ')}`;

export interface EnrichDeps {
  status(): Promise<EnrichmentStatus>;
  prompt(kind: EnrichmentKind): string;
  unskip(kind: EnrichmentKind): Promise<number>;
  out?: (text: string) => void;
}

const isKind = (v: string | undefined): v is EnrichmentKind =>
  (ENRICHMENT_KINDS as readonly string[]).includes(v ?? '');

/** The enrich:* commands; returns the exit code. */
export async function runEnrichCommand(
  command: string,
  args: string[],
  deps: EnrichDeps,
): Promise<number> {
  const out = deps.out ?? ((text: string) => process.stdout.write(`${text}\n`));
  if (command === 'enrich:status') {
    out(JSON.stringify(await deps.status(), null, 2));
    return 0;
  }
  const kind = args[0];
  if (!isKind(kind)) {
    console.error(ENRICH_USAGE);
    return 2;
  }
  if (command === 'enrich:prompt') out(deps.prompt(kind));
  else out(`${await deps.unskip(kind)} ${kind}s will be offered again.`);
  return 0;
}
