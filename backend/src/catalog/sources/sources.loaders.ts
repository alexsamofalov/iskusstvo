import { Injectable } from '@nestjs/common';
import type { SourceOwner } from '../shared/links.js';
import { batch, keyed, RequestLoaders } from '../shared/request-loaders.js';
import { SourcesRepository, type SourceRow } from './sources.repository.js';

function createSourcesLoaders(repo: SourcesRepository) {
  return {
    /** One loader per kind of owner. */
    of: keyed((owner: SourceOwner) =>
      batch<SourceRow[]>((ids) => repo.sourcesBy(owner, ids), []),
    ),
  };
}

@Injectable()
export class SourcesLoaders extends RequestLoaders<
  ReturnType<typeof createSourcesLoaders>
> {
  constructor(private readonly repo: SourcesRepository) {
    super();
  }

  protected create() {
    return createSourcesLoaders(this.repo);
  }
}
