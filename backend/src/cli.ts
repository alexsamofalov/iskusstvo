import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AudioService } from './audio/audio.definition.js';
import { AudioModule } from './audio/audio.module.js';
import {
  AUDIO_USAGE,
  DOCUMENT_USAGE,
  runImportCommand,
  USAGE,
  type EnqueueOutcome,
} from './cli/import-command.js';
import { CoreModule } from './core.module.js';
import { ATTACH_USAGE, runAttachCommand } from './cli/attach-command.js';
import { AttachmentsModule } from './attachments/attachments.module.js';
import { ImageAttachmentsService } from './attachments/image-attachments.service.js';
import { ENRICH_USAGE, runEnrichCommand } from './cli/enrich-command.js';
import { ENRICHMENT_PROMPTS } from './enrichment/enrichment.prompts.js';
import { EnrichmentModule } from './enrichment/enrichment.module.js';
import { EnrichmentService } from './enrichment/enrichment.service.js';
import { DocumentService } from './documents/document.definition.js';
import {
  DocumentModule,
  ReadingTimeModule,
} from './documents/document.module.js';
import { ReadingTimeService } from './documents/reading-time.js';
import {
  READING_TIME_USAGE,
  runReadingTimeCommand,
} from './cli/reading-time-command.js';
import { ImagesModule } from './images/images.module.js';
import { ImagesService } from './images/images.service.js';
import {
  COMPOSERS_COMMAND,
  WRITERS_COMMAND,
  type PeopleCommand,
  runScrapePainters,
  runScrapePaintings,
  runScrapeLiterature,
  runScrapeRecordings,
  SCRAPE_LITERATURE_USAGE,
  SCRAPE_RECORDINGS_USAGE,
  SCRAPE_PAINTERS_USAGE,
  SCRAPE_PAINTINGS_USAGE,
} from './cli/scrape-command.js';
import {
  COMPOSER_PROFILE,
  selectComposers,
} from './scraping/composers/composer-ranking.js';
import {
  listFiles,
  readCountries,
  readCurated,
  readExcluded,
  readFixedList,
  summarize,
  writeList,
} from './scraping/painters/painter-list.js';
import {
  PainterRanking,
  selectPainters,
  type Candidate,
  type CuratedPainter,
  type PainterFixes,
  type RankedPainter,
  type RankingProfile,
} from './scraping/painters/painter-ranking.js';
import type { RankList } from './scraping/painters/painter-ingest.service.js';
import {
  selectWriters,
  WRITER_MIN_SITELINKS,
  WRITER_PROFILE,
} from './scraping/writers/writer-ranking.js';
import { PaintersRepository } from './scraping/painters.repository.js';
import { ScrapingModule } from './scraping/scraping.module.js';
import { RecordingRecheckService } from './scraping/recordings/recording-recheck.service.js';
import { RECHECK_USAGE, runRecheckCommand } from './cli/recheck-command.js';
import { PICTURES_USAGE, runPicturesCommand } from './cli/pictures-command.js';
import {
  REPROCESS_USAGE,
  runReprocessCommand,
} from './cli/reprocess-command.js';
import { PicturesModule } from './scraping/pictures/pictures.module.js';
import { PicturesService } from './scraping/pictures/pictures.service.js';
import { ScrapingService } from './scraping/scraping.service.js';
import { RecordingScrapingService } from './scraping/recordings/recording-scraping.service.js';
import { LiteratureScrapingService } from './scraping/literature/literature-scraping.service.js';

@Module({
  imports: [
    CoreModule,
    ImagesModule,
    AudioModule,
    DocumentModule,
    ReadingTimeModule,
    ScrapingModule,
    EnrichmentModule,
    AttachmentsModule,
    PicturesModule,
  ],
})
class CliModule {}

type Enqueue = (
  url: string,
  options: { retryFailed?: boolean },
) => Promise<EnqueueOutcome>;

/** Each command: its help, and how to reach its import service in the app. */
const COMMANDS: Record<
  string,
  { usage: string; enqueue: (app: CliApp) => Enqueue }
> = {
  'images:import': {
    usage: USAGE,
    enqueue: (app) => async (url, options) => {
      const result = await app.get(ImagesService).enqueueImport(url, options);
      return { ...result, item: result.image };
    },
  },
  'audio:import': {
    usage: AUDIO_USAGE,
    enqueue: (app) => (url, options) =>
      app.get(AudioService).enqueueImport(url, options),
  },
  'documents:import': {
    usage: DOCUMENT_USAGE,
    enqueue: (app) => (url, options) =>
      app.get(DocumentService).enqueueImport(url, options),
  },
};
type CliApp = Awaited<ReturnType<typeof NestFactory.createApplicationContext>>;

/** Commands that run a task with the app rather than importing URLs. */
const enrich = (command: string) => ({
  usage: command === 'enrich:status' ? ENRICH_USAGE : '',
  run: (app: CliApp, args: string[]) => {
    const enrichment = app.get(EnrichmentService);
    return runEnrichCommand(command, args, {
      status: () => enrichment.status(),
      prompt: (kind) => ENRICHMENT_PROMPTS[kind],
      unskip: (kind) => enrichment.unskip(kind),
    });
  },
});

/**
 * Step 1 of a list ranked worldwide (composers, writers): rank, or read the list's file, save
 * it, and queue the people's details.
 */
const globalListTask = (
  list: Exclude<RankList, 'painters'>,
  profile: RankingProfile,
  minSitelinks: number,
  select: (
    candidates: Candidate[],
    curated: CuratedPainter[],
    limit: number,
    fixes: PainterFixes,
  ) => RankedPainter[],
  command: PeopleCommand,
) => ({
  usage: command.usage,
  run: (app: CliApp, args: string[]) => {
    const scraping = app.get(ScrapingService);
    const files = listFiles(list);
    return runScrapePainters(
      args,
      {
        rank: async (limit, progress) => {
          const curated = await files.readCurated();
          const candidates = await app.get(PainterRanking).fetchCandidates(
            minSitelinks,
            curated.map((c) => c.qid),
            progress,
            profile,
          );
          return select(candidates, curated, limit, {
            excluded: await files.readExcluded(),
            countries: await files.readCountries(),
          });
        },
        readList: files.readFixedList,
        writeList: files.writeList,
        summarize: (ranked) => summarize(ranked, list),
        queuePainters: async (ranked, force) => {
          await app.get(PaintersRepository).clearRanksExcept(
            ranked.map((p) => p.qid),
            list,
          );
          return scraping.queuePainters(ranked, force, list);
        },
        waitForIdle: (p) => scraping.waitForIdle(p, 5000, 'painters'),
      },
      command,
    );
  },
});

const TASKS: Record<
  string,
  { usage: string; run: (app: CliApp, args: string[]) => Promise<number> }
> = {
  'images:attach': {
    usage: ATTACH_USAGE,
    run: (app, args) => {
      const attachments = app.get(ImageAttachmentsService);
      return runAttachCommand(args, {
        attach: (target, slug, url, rights) =>
          attachments.attach(target, slug, url, rights),
      });
    },
  },
  'enrich:status': enrich('enrich:status'),
  'enrich:prompt': enrich('enrich:prompt'),
  'enrich:unskip': enrich('enrich:unskip'),
  'scrape:painters': {
    usage: SCRAPE_PAINTERS_USAGE,
    run: (app, args) => {
      const scraping = app.get(ScrapingService);
      return runScrapePainters(args, {
        rank: async (limit, progress) => {
          const curated = await readCurated();
          const candidates = await app.get(PainterRanking).fetchCandidates(
            10,
            curated.map((c) => c.qid),
            progress,
          );
          return selectPainters(candidates, curated, limit, {
            excluded: await readExcluded(),
            countries: await readCountries(),
          });
        },
        readList: readFixedList,
        writeList,
        summarize,
        queuePainters: async (list, force) => {
          await app
            .get(PaintersRepository)
            .clearRanksExcept(list.map((p) => p.qid));
          return scraping.queuePainters(list, force);
        },
        waitForIdle: (p) => scraping.waitForIdle(p, 5000, 'painters'),
      });
    },
  },
  'scrape:composers': globalListTask(
    'composers',
    COMPOSER_PROFILE,
    10,
    selectComposers,
    COMPOSERS_COMMAND,
  ),
  'scrape:writers': globalListTask(
    'writers',
    WRITER_PROFILE,
    WRITER_MIN_SITELINKS,
    selectWriters,
    WRITERS_COMMAND,
  ),
  'scrape:recordings': {
    usage: SCRAPE_RECORDINGS_USAGE,
    run: (app, args) => {
      const recordings = app.get(RecordingScrapingService);
      return runScrapeRecordings(args, {
        queueRecordings: (o) => recordings.queueRecordings(o),
        waitForIdle: (p) => recordings.waitForIdle(p),
      });
    },
  },
  'scrape:literature': {
    usage: SCRAPE_LITERATURE_USAGE,
    run: (app, args) => {
      const literature = app.get(LiteratureScrapingService);
      return runScrapeLiterature(args, {
        queueLiterature: (o) => literature.queueLiterature(o),
        waitForIdle: (p) => literature.waitForIdle(p),
      });
    },
  },
  'scrape:pictures': {
    usage: PICTURES_USAGE,
    run: (app, args) => {
      const pictures = app.get(PicturesService);
      return runPicturesCommand(args, { fill: (o) => pictures.fill(o) });
    },
  },
  'images:reprocess': {
    usage: REPROCESS_USAGE,
    run: (app, args) => {
      const images = app.get(ImagesService);
      return runReprocessCommand(args, {
        reprocessWiderThan: (width) => images.reprocessWiderThan(width),
      });
    },
  },
  'books:reading-time': {
    usage: READING_TIME_USAGE,
    run: (app, args) => {
      const readingTime = app.get(ReadingTimeService);
      return runReadingTimeCommand(args, {
        countStored: (o, progress) => readingTime.countStored(o, progress),
      });
    },
  },
  'recordings:recheck': {
    usage: RECHECK_USAGE,
    run: (app, args) => {
      const recheck = app.get(RecordingRecheckService);
      return runRecheckCommand(args, {
        recheck: (o) => recheck.recheckArchive(o),
      });
    },
  },
  'scrape:paintings': {
    usage: SCRAPE_PAINTINGS_USAGE,
    run: (app, args) => {
      const scraping = app.get(ScrapingService);
      return runScrapePaintings(args, {
        queuePaintings: (o) => scraping.queuePaintings(o),
        waitForIdle: (p) => scraping.waitForIdle(p),
      });
    },
  },
};

const [command, ...args] = process.argv.slice(2);
const entry = command ? COMMANDS[command] : undefined;
const task = command ? TASKS[command] : undefined;

if (!entry && !task) {
  console.error(command ? `Unknown command "${command}"\n` : '');
  console.error(
    [...Object.values(COMMANDS), ...Object.values(TASKS)]
      .map((c) => c.usage)
      .filter(Boolean)
      .join('\n\n'),
  );
  process.exit(2);
}

// One-shot process: it only writes outbox messages; the API/worker relays deliver them.
process.env.OUTBOX_RELAY_ENABLED ??= 'false';

const app = await NestFactory.createApplicationContext(CliModule, {
  logger: ['error', 'warn'],
});
try {
  process.exitCode = task
    ? await task.run(app, args)
    : await runImportCommand(args, {
        // images:import's help is the default, so it doesn't need passing.
        usage: entry!.usage === USAGE ? undefined : entry!.usage,
        enqueueImport: entry!.enqueue(app),
      });
} finally {
  await app.close();
}
