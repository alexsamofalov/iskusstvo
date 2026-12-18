import { metrics } from '@opentelemetry/api';

/**
 * Business metrics for the import pipeline. Without the OTel SDK running (tests, plain dev)
 * the API hands out no-op instruments, so recording costs nothing.
 */
const meter = metrics.getMeter('iskusstvo.images');

export const imageMetrics = {
  duration: meter.createHistogram('image_import.duration', {
    description: 'Time to download, encode and store one image',
    unit: 'ms',
  }),
  downloadedBytes: meter.createCounter('image_import.downloaded_bytes', {
    description: 'Bytes downloaded from image sources',
    unit: 'By',
  }),
  outcomes: meter.createCounter('image_import.outcomes', {
    description:
      'Finished import attempts by outcome (ready, duplicate, failed, retry)',
  }),
};
