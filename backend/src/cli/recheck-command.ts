import { parseArgs } from 'node:util';
import type {
  RecheckOptions,
  RecheckReport,
} from '../scraping/recordings/recording-recheck.service.js';

export interface RecheckCommandDeps {
  recheck(options: RecheckOptions): Promise<RecheckReport>;
  out?: (line: string) => void;
  err?: (line: string) => void;
}

export const RECHECK_USAGE = `Usage: cli recordings:recheck [--apply]

Checks the Internet Archive albums in the catalog against the rule new ones must pass (the item
names this composer's music, not a namesake's or nobody's), reading each item again (about one a
second). Without --apply it only reports.
  --apply     credit a namesake's album to them; delete the rest with their tracks and mp3s
  --help, -h  show this help`;

/**
 * `recordings:recheck`
 * @returns process exit code: 0 when done, 2 on usage errors
 */
export async function runRecheckCommand(
  argv: string[],
  deps: RecheckCommandDeps,
): Promise<number> {
  const out = deps.out ?? ((line: string) => console.log(line));
  const err = deps.err ?? ((line: string) => console.error(line));
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      options: {
        apply: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
      },
      allowPositionals: false,
    });
  } catch (error) {
    err(`${(error as Error).message}\n\n${RECHECK_USAGE}`);
    return 2;
  }
  if (parsed.values.help) {
    out(RECHECK_USAGE);
    return 0;
  }
  const apply = parsed.values.apply ?? false;
  let shown = -1;
  const report = await deps.recheck({
    apply,
    onProgress: (done, total) => {
      const step = Math.floor((done / Math.max(total, 1)) * 10);
      if (step !== shown) {
        shown = step;
        out(`${done}/${total} albums`);
      }
    },
  });
  const tracks = report.removed.reduce((sum, r) => sum + r.tracks, 0);
  out(
    `${report.checked} checked: ${report.kept} kept, ${report.recredited.length} ${apply ? '' : 'to be '}credited to a namesake, ${report.removed.length} ${apply ? '' : 'to be '}deleted (${tracks} tracks), ${report.unreachable.length} not answered`,
  );
  for (const r of report.recredited) out(`  → ${r.album}: ${r.from} → ${r.to}`);
  for (const r of report.removed)
    out(`  ✗ ${r.album} (${r.composer}, ${r.tracks})`);
  if (!apply && (report.recredited.length || report.removed.length))
    out('Nothing changed: run again with --apply.');
  return 0;
}
