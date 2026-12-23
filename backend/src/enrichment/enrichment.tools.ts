import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import type { CallToolResult } from '@modelcontextprotocol/server';
import {
  type ArtistEnrichment,
  artistEnrichmentSchema,
  type PaintingEnrichment,
  paintingEnrichmentSchema,
  type SkipEnrichment,
  skipSchema,
} from './enrichment.schemas.js';
import {
  CLAIM_MINUTES,
  EnrichmentService,
  type EnrichmentStatus,
  type SaveResult,
} from './enrichment.service.js';

/** Said when the queue is empty: the night script stops on it. */
export const NOTHING_LEFT =
  'NOTHING_LEFT: every item is enriched, claimed or skipped.';

/** The MCP tools: thin, each one call into EnrichmentService. */
@Injectable()
export class EnrichmentTools {
  constructor(private readonly enrichment: EnrichmentService) {}

  @Tool({
    name: 'enrichment_status',
    description:
      'How many artists and paintings are left to enrich, enriched, claimed and skipped.',
    annotations: { readOnlyHint: true },
  })
  status(): Promise<EnrichmentStatus> {
    return this.enrichment.status();
  }

  @Tool({
    name: 'next_artist_to_enrich',
    description: `Takes the best-ranked artist (painter, composer or writer) not yet enriched (yours for ${CLAIM_MINUTES} minutes) and returns everything the catalog knows: names, biographies, countries, styles, professions, keywords, sources, some of their works, the languages to write in, and the style and profession slugs to choose from.`,
  })
  async nextArtist(): Promise<string | object> {
    return (await this.enrichment.nextArtist()) ?? NOTHING_LEFT;
  }

  @Tool({
    name: 'save_artist_enrichment',
    description:
      'Saves what you add to an artist. Only adds: names fill missing languages, a biography replaces none or an AI-written one, years only when unknown. Returns what was saved and what was ignored, and why.',
    inputSchema: artistEnrichmentSchema,
  })
  saveArtist(input: ArtistEnrichment): Promise<SaveResult> {
    return this.enrichment.saveArtist(input);
  }

  @Tool({
    name: 'next_painting_to_enrich',
    description: `Takes the next painting to enrich (yours for ${CLAIM_MINUTES} minutes): its facts as JSON and its image, 800 px wide. Look at the image before you describe it.`,
  })
  async nextPainting(): Promise<CallToolResult> {
    const next = await this.enrichment.nextPainting();
    if (!next) return { content: [{ type: 'text', text: NOTHING_LEFT }] };
    return {
      content: [
        { type: 'text', text: JSON.stringify(next.painting, null, 1) },
        ...(next.image
          ? [
              {
                type: 'image' as const,
                data: next.image.toString('base64'),
                mimeType: 'image/jpeg',
              },
            ]
          : [
              {
                type: 'text' as const,
                text: 'The image could not be read: describe only what you know.',
              },
            ]),
      ],
    };
  }

  @Tool({
    name: 'save_painting_enrichment',
    description:
      'Saves what you add to a painting. Only adds: titles fill missing languages, a description replaces none or an AI-written one, years only when unknown, keywords keep the weight a source gave. Returns what was saved and what was ignored, and why.',
    inputSchema: paintingEnrichmentSchema,
  })
  savePainting(input: PaintingEnrichment): Promise<SaveResult> {
    return this.enrichment.savePainting(input);
  }

  @Tool({
    name: 'skip_enrichment',
    description:
      'Gives back an artist or painting you can’t enrich reliably, with the reason: it is not offered again.',
    inputSchema: skipSchema,
  })
  async skip(input: SkipEnrichment): Promise<string> {
    await this.enrichment.skip(input);
    return `Skipped ${input.kind} ${input.id}.`;
  }
}
