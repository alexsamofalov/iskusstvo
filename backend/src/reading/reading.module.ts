import { Module } from '@nestjs/common';
import { ReadingRepository } from './reading.repository.js';
import { AccountReadingResolver, ReadingResolver } from './reading.resolver.js';
import { ReadingService } from './reading.service.js';

/** Members' places in books, so they follow the reader to any device, and books they read. */
@Module({
  providers: [
    ReadingRepository,
    ReadingService,
    ReadingResolver,
    AccountReadingResolver,
  ],
})
export class ReadingModule {}
