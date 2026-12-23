import { Module } from '@nestjs/common';
import { McpModule } from '@nestjs/mcp';
import { EnrichmentModule } from '../enrichment/enrichment.module.js';

/**
 * The MCP server a local Claude enriches the catalog through: Streamable HTTP at /mcp,
 * stateless. It has no auth, so AppModule loads it only with MCP_ENABLED=true, which only the
 * dev stack sets: never expose it.
 */
@Module({
  imports: [
    EnrichmentModule,
    McpModule.forRoot({
      name: 'iskusstvo',
      version: '1.0.0',
      instructions:
        'Enrichment of the iskusstvo art catalog. Start from an enrich-<kind> prompt (enrich-artist, enrich-painting…): one item per run.',
      include: [EnrichmentModule],
      path: 'mcp',
    }),
  ],
})
export class McpServerModule {}
