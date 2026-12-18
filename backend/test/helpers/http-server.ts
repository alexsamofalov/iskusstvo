import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export type Handler = (req: IncomingMessage, res: ServerResponse) => void;

export interface TestServer {
  /** Base URL, e.g. http://127.0.0.1:54321 */
  url: string;
  /** Replace the route table. */
  routes: Map<string, Handler>;
  /** Paths requested, in order. */
  requests: string[];
  close(): Promise<void>;
}

/** A tiny HTTP server on a random local port for download tests. */
export async function startTestServer(host = '127.0.0.1'): Promise<TestServer> {
  const routes = new Map<string, Handler>();
  const requests: string[] = [];
  const server = http.createServer((req, res) => {
    requests.push(req.url ?? '');
    const handler = routes.get((req.url ?? '').split('?')[0]);
    if (handler) return handler(req, res);
    res.statusCode = 404;
    res.end('not found');
  });
  await new Promise<void>((resolve) => server.listen(0, host, resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://${host}:${port}`,
    routes,
    requests,
    close: () =>
      new Promise((resolve, reject) => {
        server.closeAllConnections();
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

export function sendImage(body: Buffer, contentType = 'image/jpeg'): Handler {
  return (_req, res) => {
    res.writeHead(200, {
      'content-type': contentType,
      'content-length': body.length,
    });
    res.end(body);
  };
}
