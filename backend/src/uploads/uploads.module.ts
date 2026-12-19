import { Module } from '@nestjs/common';
import { HostRateLimiter } from './host-rate-limiter.js';
import { StorageSource } from './storage-source.js';

/**
 * What every file import shares (images, audio, book files): recognizing files in our bucket's
 * raw/ area. The rest of src/uploads is plain functions (safe download, URL normalizing,
 * worker steps) that need no module.
 */
@Module({
  providers: [StorageSource],
  exports: [StorageSource],
})
export class UploadsModule {}

/**
 * The worker side: one per-host download budget for all imports. Nest keeps one instance of a
 * module, so every importer gets the same HostRateLimiter.
 */
@Module({
  providers: [HostRateLimiter],
  exports: [HostRateLimiter],
})
export class UploadsWorkerModule {}
