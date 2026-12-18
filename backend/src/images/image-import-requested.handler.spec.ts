import {
  context,
  propagation,
  trace,
  type TextMapPropagator,
} from '@opentelemetry/api';
import type { OutboxHandlerContext } from '@nestjs/outbox';
import { ImageImportRequestedHandler } from './image-import-requested.handler.js';
import type { ImagesService } from './images.service.js';

/** Minimal traceparent propagator (the SDK registers the real W3C one at runtime). */
const traceparent: TextMapPropagator = {
  inject: () => undefined,
  extract(ctx, carrier, getter) {
    const [, traceId, spanId] = String(
      getter.get(carrier, 'traceparent') ?? '',
    ).split('-');
    if (!traceId || !spanId) return ctx;
    return trace.setSpanContext(ctx, {
      traceId,
      spanId,
      traceFlags: 1,
      isRemote: true,
    });
  },
  fields: () => ['traceparent'],
};

const msg = (headers: Record<string, string>) =>
  ({ message: { headers } }) as unknown as Pick<
    OutboxHandlerContext,
    'message'
  >;

describe('ImageImportRequestedHandler', () => {
  afterEach(() => {
    propagation.disable();
    vi.restoreAllMocks();
  });

  it('puts the import job on the queue', async () => {
    const images = { queueImport: vi.fn().mockResolvedValue(true) };
    await new ImageImportRequestedHandler(
      images as unknown as ImagesService,
    ).enqueue({ imageId: 'img-1' });
    expect(images.queueImport).toHaveBeenCalledWith('img-1');
  });

  it('lets queue errors through so the outbox relay retries', async () => {
    const images = {
      queueImport: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    };
    const handler = new ImageImportRequestedHandler(
      images as unknown as ImagesService,
    );
    await expect(
      handler.enqueue({ imageId: 'img-1' }, msg({})),
    ).rejects.toThrow('ECONNREFUSED');
  });

  it('continues the trace carried in the message headers (W3C traceparent)', async () => {
    propagation.setGlobalPropagator(traceparent);
    const withSpy = vi.spyOn(context, 'with');
    const images = { queueImport: vi.fn().mockResolvedValue(true) };
    const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';

    await new ImageImportRequestedHandler(
      images as unknown as ImagesService,
    ).enqueue(
      { imageId: 'img-1' },
      msg({ traceparent: `00-${traceId}-00f067aa0ba902b7-01` }),
    );

    const parent = withSpy.mock.calls[0][0];
    expect(trace.getSpanContext(parent)).toMatchObject({
      traceId,
      isRemote: true,
    });
    expect(images.queueImport).toHaveBeenCalledWith('img-1');
  });
});
