import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DRIZZLE, type Database } from '../db/db.module.js';
import { languages } from '../db/schema/index.js';

/** The catalog's locales: what scrapers ask sources for. Read once per process. */
@Injectable()
export class CatalogLocales {
  private codes?: Promise<string[]>;

  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  list(): Promise<string[]> {
    this.codes ??= this.db
      .select({ code: languages.code })
      .from(languages)
      .where(eq(languages.isLocale, true))
      .then((rows) => rows.map((r) => r.code));
    return this.codes;
  }
}
