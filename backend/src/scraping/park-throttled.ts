import { DelayedError, type Job } from 'bullmq';
import { SourceThrottledError } from './source-http.js';

/** How often a job may be parked while its source blocks us: 16 × 15 min = 4 hours. */
export const MAX_THROTTLED_DELAYS = 16;

/**
 * Runs a source request, or parks the job until the source lets us in again: a block isn't
 * the job's fault, so it doesn't use up an attempt (capped, then it fails as usual).
 * @throws DelayedError once the job is parked (BullMQ's signal), else what `fetch` threw
 */
export async function fetchOrPark<T>(
  job: Job<{ throttledDelays?: number }>,
  token: string | undefined,
  fetch: () => Promise<T>,
  onParked: (error: SourceThrottledError) => void,
): Promise<T> {
  try {
    return await fetch();
  } catch (error) {
    const delays = job.data.throttledDelays ?? 0;
    if (
      !(error instanceof SourceThrottledError) ||
      !token ||
      delays >= MAX_THROTTLED_DELAYS
    )
      throw error;
    await job.updateData({ ...job.data, throttledDelays: delays + 1 });
    await job.moveToDelayed(Date.now() + error.retryAfterMs, token);
    onParked(error);
    throw new DelayedError();
  }
}
