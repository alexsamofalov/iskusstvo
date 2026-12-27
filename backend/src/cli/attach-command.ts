import { parseArgs } from 'node:util';
import {
  ATTACH_TARGETS,
  type AttachTarget,
} from '../attachments/image-attachments.service.js';
import { IMAGE_LICENSES, type ImageLicense } from '../db/schema/index.js';

export interface AttachCommandDeps {
  attach(
    target: AttachTarget,
    slug: string,
    url: string,
    rights?: { license: ImageLicense; credit?: string },
  ): Promise<{ created: boolean; image: { id: string; status: string } }>;
  out?: (line: string) => void;
  err?: (line: string) => void;
}

export const ATTACH_USAGE = `Usage: cli images:attach <artist|track|album|book|novel|poem> <slug> <url> [--license pd|cc0] [--credit text]

Imports an image and attaches it: to an artist (a composer's or painter's portrait, after their
other images), or as the one picture of a music track or album, a book (its cover), a novel or
a poem (replacing the one it had).
  --license   pd or cc0, for an image from a free source
  --credit    who to credit (with --license)
  --help, -h  show this help`;

/**
 * `images:attach`
 * @returns process exit code: 0 when attached, 1 if it failed, 2 on usage errors
 */
export async function runAttachCommand(
  argv: string[],
  deps: AttachCommandDeps,
): Promise<number> {
  const out = deps.out ?? ((line: string) => console.log(line));
  const err = deps.err ?? ((line: string) => console.error(line));

  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        license: { type: 'string' },
        credit: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) {
    err(`${(error as Error).message}\n\n${ATTACH_USAGE}`);
    return 2;
  }
  const { values, positionals } = parsed;
  if (values.help) {
    out(ATTACH_USAGE);
    return 0;
  }
  const [target, slug, url, ...rest] = positionals;
  const problem =
    !target || !slug || !url || rest.length > 0
      ? 'Give a target, a slug and a URL'
      : !ATTACH_TARGETS.includes(target as AttachTarget)
        ? `Unknown target "${target}"`
        : values.license !== undefined &&
            !IMAGE_LICENSES.includes(values.license as ImageLicense)
          ? `Unknown license "${values.license}"`
          : values.credit !== undefined && values.license === undefined
            ? 'A credit needs a license'
            : undefined;
  if (problem) {
    err(`${problem}\n\n${ATTACH_USAGE}`);
    return 2;
  }

  try {
    const { created, image } = await deps.attach(
      target as AttachTarget,
      slug!,
      url!,
      values.license
        ? { license: values.license as ImageLicense, credit: values.credit }
        : undefined,
    );
    out(
      `attached  ${image.id}  ${created ? 'new, queued' : image.status}  → ${target} ${slug}`,
    );
    return 0;
  } catch (error) {
    err(`failed  ${(error as Error).message}`);
    return 1;
  }
}
