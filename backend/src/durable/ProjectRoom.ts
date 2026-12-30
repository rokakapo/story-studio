import { DurableObject } from 'cloudflare:workers';
import { Env } from '../env';

/**
 * SQLite-backed Durable Object for realtime team sync & presence per film project.
 * Broadcasts lightweight update events to connected Electron clients via WebSocket.
 */
export class ProjectRoom extends DurableObject<Env> {
  private sessions = new Set<WebSocket>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // Internal broadcast triggered by Worker API routes after a DB write
    if (request.method === 'POST' && url.pathname === '/broadcast') {
      const payload = await request.text();
      for (const ws of this.sessions) {
        try {
          ws.send(payload);
        } catch {
          this.sessions.delete(ws);
        }
      }
      return Response.json({ delivered: this.sessions.size });
    }

    // WebSocket upgrade for live presence
    if (request.headers.get('Upgrade') === 'websocket') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      server.accept();
      this.sessions.add(server);

      server.addEventListener('close', () => {
        this.sessions.delete(server);
      });
      server.addEventListener('error', () => {
        this.sessions.delete(server);
      });

      return new Response(null, { status: 101, webSocket: client });
    }

    return Response.json({ online: this.sessions.size });
  }
}
