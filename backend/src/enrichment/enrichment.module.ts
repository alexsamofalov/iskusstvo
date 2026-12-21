import { Module } from '@nestjs/common';
import { CatalogLocales } from '../scraping/catalog-locales.js';
import { TermsWriter } from '../scraping/ingest/terms.writer.js';
import { EnrichmentPrompts } from './enrichment.prompts.js';
import { EnrichmentService } from './enrichment.service.js';
import { EnrichmentTools } from './enrichment.tools.js';

/** AI enrichment: the service, and the MCP tools and prompts Claude runs it with. */
@Module({
  providers: [
    EnrichmentService,
    TermsWriter,
    CatalogLocales,
    EnrichmentTools,
    EnrichmentPrompts,
  ],
  exports: [EnrichmentService],
})
export class EnrichmentModule {}
