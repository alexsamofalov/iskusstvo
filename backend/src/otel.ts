/**
 * OpenTelemetry bootstrap: traces + metrics over OTLP (vendor-neutral; locally Grafana LGTM).
 * Must run before the app imports anything, so it is preloaded:
 *   node --import ./dist/otel.js dist/main.js        (see package.json scripts)
 * Does nothing unless OTEL_EXPORTER_OTLP_ENDPOINT is set — tests and plain dev runs stay untouched.
 * Standard OTEL_* env vars apply (OTEL_SERVICE_NAME, OTEL_TRACES_SAMPLER, …).
 */
import { register } from 'node:module';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-proto';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { NodeSDK } from '@opentelemetry/sdk-node';

export function startTelemetry(
  env: NodeJS.ProcessEnv = process.env,
): NodeSDK | undefined {
  if (!env.OTEL_EXPORTER_OTLP_ENDPOINT) return undefined;

  // ESM: let instrumentations patch modules loaded through `import` too.
  register('@opentelemetry/instrumentation/hook.mjs', import.meta.url);

  const sdk = new NodeSDK({
    traceExporter: new OTLPTraceExporter(),
    metricReaders: [
      new PeriodicExportingMetricReader({ exporter: new OTLPMetricExporter() }),
    ],
    instrumentations: [
      getNodeAutoInstrumentations({
        // Noise: every file read and DNS lookup would become a span.
        '@opentelemetry/instrumentation-fs': { enabled: false },
        '@opentelemetry/instrumentation-dns': { enabled: false },
        '@opentelemetry/instrumentation-net': { enabled: false },
        // Only queries that belong to a request or job: the outbox relay polls Postgres every
        // second, and each poll would otherwise become a trace of its own.
        '@opentelemetry/instrumentation-pg': { requireParentSpan: true },
        '@opentelemetry/instrumentation-ioredis': { requireParentSpan: true },
        // Health probes every few seconds aren't interesting traces.
        '@opentelemetry/instrumentation-http': {
          ignoreIncomingRequestHook: (req) =>
            req.url?.startsWith('/health') ?? false,
        },
      }),
    ],
  });
  sdk.start();
  process.on('SIGTERM', function flushOnSigterm() {
    // Nest's enableShutdownHooks() closes the app first (the last jobs and requests still make
    // spans), then re-raises SIGTERM. Flush only when that second signal reaches us alone.
    if (process.listenerCount('SIGTERM') > 1) return;
    process.removeListener('SIGTERM', flushOnSigterm);
    // Hold the event loop open: the export is asynchronous and nothing else is left running.
    const keepAlive = setInterval(() => undefined, 1000);
    void sdk
      .shutdown()
      .catch(() => undefined) // a collector that is down must not block the exit
      .finally(() => {
        clearInterval(keepAlive);
        process.kill(process.pid, 'SIGTERM'); // default action now: exit as signalled
      });
  });
  return sdk;
}

startTelemetry();
