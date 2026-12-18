import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import type { EnqueueResult } from '../images/images.service.js';

export interface ImportCommandDeps {
  enqueueImport(
    url: string,
    options: { retryFailed?: boolean },
  ): Promise<EnqueueResult>;
  readFile?: (path: string) => Promise<string>;
  out?: (line: string) => void;
  err?: (line: string) => void;
}

export const USAGE = `Usage: cli images:import [--retry-failed] [--file urls.txt] <url> [url...]

Queues images for import. Duplicates (same normalized URL) are skipped.
  --file, -f       read URLs from a file (one per line; blank lines and # comments ignored)
  --retry-failed   re-queue URLs whose previous import failed
  --help, -h       show this help`;

/** Parses URL lines: trims, skips blanks and `#` comments. */
export function parseUrlList(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));
}

/**
 * `images:import` — usable from a shell, a cron job or a Kubernetes CronJob.
 * @returns process exit code: 0 when every URL was accepted, 1 if any failed, 2 on usage errors
 */
export async function runImportCommand(
  argv: string[],
  deps: ImportCommandDeps,
): Promise<number> {
  const out = deps.out ?? ((line: string) => console.log(line));
  const err = deps.err ?? ((line: string) => console.error(line));
  const read = deps.readFile ?? ((path: string) => readFile(path, 'utf8'));

  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        file: { type: 'string', short: 'f' },
        'retry-failed': { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    });
  } catch (error) {
    err((error as Error).message);
    err(USAGE);
    return 2;
  }

  if (parsed.values.help) {
    out(USAGE);
    return 0;
  }

  const urls = [...parsed.positionals];
  if (parsed.values.file) {
    try {
      urls.push(...parseUrlList(await read(parsed.values.file)));
    } catch (error) {
      err(`Cannot read ${parsed.values.file}: ${(error as Error).message}`);
      return 2;
    }
  }
  if (urls.length === 0) {
    err('No URLs given.');
    err(USAGE);
    return 2;
  }

  let failures = 0;
  const counts = { created: 0, existing: 0, requeued: 0 };
  for (const url of urls) {
    try {
      const result = await deps.enqueueImport(url, {
        retryFailed: parsed.values['retry-failed'],
      });
      const label = result.created
        ? 'queued'
        : result.queued
          ? 'requeued'
          : `exists (${result.image.status})`;
      if (result.created) counts.created++;
      else if (result.queued) counts.requeued++;
      else counts.existing++;
      out(
        `${label.padEnd(18)} ${result.image.id}  ${result.image.originalUrl}`,
      );
    } catch (error) {
      failures++;
      err(`${'error'.padEnd(18)} ${url}  ${(error as Error).message}`);
    }
  }
  out(
    `\n${counts.created} queued, ${counts.requeued} requeued, ${counts.existing} already known, ${failures} failed`,
  );
  return failures > 0 ? 1 : 0;
}
