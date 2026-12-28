import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { ApolloServerPluginLandingPageLocalDefault } from '@apollo/server/plugin/landingPage/default';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GraphQLModule } from '@nestjs/graphql';
import { ThrottlerModule } from '@nestjs/throttler';
import { createObserveModule } from '@nestjs/observe';
import { join } from 'node:path';
import { MailModule } from '@nestjs/mail';
import { AccountsModule } from './accounts/accounts.module.js';
import { CollectionsModule } from './collections/collections.module.js';
import { ReactionsModule } from './reactions/reactions.module.js';
import { ReadingModule } from './reading/reading.module.js';
import { ForYouModule } from './for-you/for-you.module.js';
import { mailModuleOptions } from './mail/mail.config.js';
import { QueuesDashboardModule } from './admin/queues-dashboard.module.js';
import type { Env } from './config/env.js';
import { CoreModule } from './core.module.js';
import { HealthModule } from './health/health.module.js';
import { AudioGraphqlModule } from './audio/audio.module.js';
import { DocumentGraphqlModule } from './documents/document.module.js';
import { AttachmentsGraphqlModule } from './attachments/attachments.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { ImagesGraphqlModule } from './images/images.module.js';
import { McpServerModule } from './mcp/mcp-server.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

/** HTTP/GraphQL API process. */
@Module({
  imports: [
    CoreModule,
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      // Code-first: the schema is generated from the TypeScript models and committed,
      // so API changes show up as diffs in pull requests (and feed frontend codegen).
      // In production the schema is built in memory (the image's filesystem is read-only).
      autoSchemaFile:
        process.env.NODE_ENV === 'production'
          ? true
          : (process.env.GRAPHQL_SCHEMA_FILE ??
            join(process.cwd(), 'schema/schema.gql')),
      sortSchema: true,
      graphiql: false,
      plugins: [ApolloServerPluginLandingPageLocalDefault()],
      context: ({ req }: { req: unknown }) => ({ req }),
    }),
    // Rate limits for the expensive admin mutations (applied per resolver with GqlThrottlerGuard).
    // In-memory per API instance; with several replicas, swap in a Redis storage.
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => [
        {
          name: 'default',
          ttl: 60_000,
          limit: config.get('IMPORT_RATE_LIMIT_PER_MIN', { infer: true }),
        },
      ],
    }),
    ImagesGraphqlModule,
    AudioGraphqlModule,
    DocumentGraphqlModule,
    CatalogModule,
    AttachmentsGraphqlModule,
    HealthModule,
    MailModule.forRootAsync(mailModuleOptions),
    AccountsModule,
    ReactionsModule,
    CollectionsModule,
    ReadingModule,
    ForYouModule,
    QueuesDashboardModule,
    // The enrichment MCP server has no auth: only for a local Claude, only where it's switched on.
    ...(['true', '1'].includes(process.env.MCP_ENABLED ?? '')
      ? [McpServerModule]
      : []),
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com,
    // then run `npx @nestjs/observe link` to write your key pair into .env.
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
      appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
      serviceId: 'backend',
    }),
  ],
})
export class AppModule {}
