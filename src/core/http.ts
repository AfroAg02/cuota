import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { HubCore, HubResult } from './hub';

export interface ServerOptions {
  host: string;
  port: number;
  /** Solo para pruebas desde un navegador (el teléfono usa HTTP nativo y no lo necesita). */
  devCors?: boolean;
}

const MAX_BODY = 12 * 1024 * 1024;

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('too-large'), { code: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function send(res: ServerResponse, status: number, body: unknown, cors: boolean) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
    'cache-control': 'no-store',
    ...(cors ? { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS' } : {}),
  });
  res.end(text);
}

/**
 * Servidor HTTP mínimo del centro de sincronización. Tres rutas, sin estado propio:
 *   GET /v1/hello   quién soy (sin datos)    POST /v1/pair   vincular    POST /v1/sync   sincronizar
 */
export class HubServer {
  private server: Server | null = null;
  listening = false;
  lastError: string | null = null;

  private hub: HubCore;
  opts: ServerOptions;

  constructor(hub: HubCore, opts: ServerOptions) {
    this.hub = hub;
    this.opts = opts;
  }

  start(): Promise<void> {
    if (this.server) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const server = createServer((req, res) => { void this.handle(req, res); });
      server.headersTimeout = 10_000;
      server.requestTimeout = 30_000;
      server.keepAliveTimeout = 5_000;
      server.maxHeadersCount = 40;
      server.once('error', (e: NodeJS.ErrnoException) => {
        this.server = null;
        this.listening = false;
        this.lastError = e.code === 'EADDRINUSE' ? `El puerto ${this.opts.port} ya está en uso por otro programa.`
          : e.code === 'EACCES' ? `No hay permiso para usar el puerto ${this.opts.port}.` : e.message;
        reject(new Error(this.lastError));
      });
      server.listen(this.opts.port, this.opts.host, () => {
        this.server = server;
        this.listening = true;
        this.lastError = null;
        server.on('error', (e) => { this.lastError = e.message; });
        resolve();
      });
    });
  }

  stop(): Promise<void> {
    const s = this.server;
    this.server = null;
    this.listening = false;
    if (!s) return Promise.resolve();
    return new Promise((resolve) => {
      s.close(() => resolve());
      s.closeAllConnections?.();
    });
  }

  get port(): number {
    const a = this.server?.address();
    return a && typeof a === 'object' ? a.port : this.opts.port;
  }

  private async handle(req: IncomingMessage, res: ServerResponse) {
    const cors = !!this.opts.devCors;
    try {
      const url = (req.url ?? '').split('?')[0];
      const ip = (req.socket.remoteAddress ?? '').replace(/^::ffff:/, '');
      if (req.method === 'OPTIONS' && cors) return send(res, 204, {}, cors);
      if (req.method === 'GET' && url === '/v1/hello') return send(res, 200, this.hub.hello(), cors);
      if (req.method === 'POST' && (url === '/v1/pair' || url === '/v1/sync')) {
        let json: { d?: unknown; ct?: unknown };
        try { json = JSON.parse(await readBody(req)) as typeof json; } catch (e) {
          return send(res, (e as { code?: number }).code === 413 ? 413 : 400, { error: 'bad-request' }, cors);
        }
        const out: HubResult = url === '/v1/pair'
          ? await this.hub.handlePair(json.d, json.ct, ip)
          : await this.hub.handleSync(json.d, json.ct, ip);
        return send(res, out.status, out.body, cors);
      }
      return send(res, 404, { error: 'not-found' }, cors);
    } catch {
      // Un fallo en una petición nunca debe tumbar el servicio.
      if (!res.headersSent) send(res, 500, { error: 'internal' }, cors);
      else res.end();
    }
  }
}
