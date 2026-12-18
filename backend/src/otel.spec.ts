import { execFile } from 'node:child_process';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** The SDK patches the whole process, so it runs in a child process here. */
function child(env: Record<string, string>, script: string) {
  return run(
    process.execPath,
    [
      '--import',
      './src/otel.ts',
      '--input-type=module',
      '-e',
      // Like a real app (a listening server, Redis connections), keep the event loop busy:
      // signal handlers alone don't, and the child would exit before handling SIGTERM.
      `setInterval(() => undefined, 1000);\n${script}`,
    ],
    {
      cwd: process.cwd(),
      env: { ...process.env, ...env },
      timeout: 20_000,
    },
  );
}

/** A fake OTLP collector that records every request line, in order. */
async function collector() {
  const received: string[] = [];
  const server = createServer((req: IncomingMessage, res) => {
    received.push(`${req.method} ${req.url}`);
    req.resume();
    req.on('end', () => res.writeHead(200).end());
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { received, url, close: () => server.close() };
}

/** The child ends by its own SIGTERM, like a stopped container: execFile reports that as an error. */
async function stoppedBySigterm(work: Promise<unknown>) {
  await expect(work).rejects.toMatchObject({ signal: 'SIGTERM' });
}

describe('src/otel.ts (OpenTelemetry bootstrap)', () => {
  it('exports spans of instrumented HTTP calls when the process gets SIGTERM', async () => {
    const otlp = await collector();
    try {
      await stoppedBySigterm(
        child(
          {
            OTEL_EXPORTER_OTLP_ENDPOINT: otlp.url,
            OTEL_SERVICE_NAME: 'otel-test',
          },
          // An outgoing HTTP call becomes a span; SIGTERM makes the SDK flush, then exit.
          `const http = await import('node:http');
           await new Promise((r) => http.get('${otlp.url}/ping', (res) => { res.resume(); res.on('end', r); }));
           process.kill(process.pid, 'SIGTERM');`,
        ),
      );
    } finally {
      otlp.close();
    }
    expect(otlp.received).toContain('GET /ping');
    expect(otlp.received).toContain('POST /v1/traces');
  });

  it('flushes only after Nest has closed the app (enableShutdownHooks re-raises SIGTERM)', async () => {
    const otlp = await collector();
    try {
      await stoppedBySigterm(
        child(
          {
            OTEL_EXPORTER_OTLP_ENDPOINT: otlp.url,
            OTEL_SERVICE_NAME: 'otel-test',
          },
          // Stand-in for Nest: on SIGTERM it does work while closing (a span), then removes its
          // listener and re-raises the signal, as NestApplicationContext does.
          `const http = await import('node:http');
           process.on('SIGTERM', async function nest() {
             await new Promise((r) => setTimeout(r, 200));
             await new Promise((r) => http.get('${otlp.url}/closing', (res) => { res.resume(); res.on('end', r); }));
             process.removeListener('SIGTERM', nest);
             process.kill(process.pid, 'SIGTERM');
           });
           process.kill(process.pid, 'SIGTERM');`,
        ),
      );
    } finally {
      otlp.close();
    }
    const closing = otlp.received.indexOf('GET /closing');
    expect(closing).toBeGreaterThanOrEqual(0);
    // The export comes after the work done during close, so that span is in it.
    expect(otlp.received.indexOf('POST /v1/traces')).toBeGreaterThan(closing);
  });

  it('does nothing without OTEL_EXPORTER_OTLP_ENDPOINT', async () => {
    const { stdout } = await child(
      { OTEL_EXPORTER_OTLP_ENDPOINT: '' },
      `const { trace } = await import('@opentelemetry/api');
       // No SDK registered → the global tracer provider is the no-op proxy.
       console.log(trace.getTracer('x').startSpan('y').isRecording());
       process.exit(0);`,
    );
    expect(stdout.trim()).toBe('false');
  });
});
