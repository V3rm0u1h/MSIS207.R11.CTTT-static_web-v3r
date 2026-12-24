// Ported from LAB6/EXERCISE/ex1/server/src/dev/localPusher.js (ex1 unchanged).
// Development-only Pusher Channels server: the subset of the protocol used by
// `pusher` (HTTP events API) and `pusher-js` (WebSocket protocol 7). Not for
// production: requests are not signature-verified.
import http from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';

interface Stats {
  connectionsOpened: number;
  connectionsClosed: number;
  eventsPublished: number;
  deliveries: number;
}

const safeJson = (text: string): Record<string, unknown> => {
  try {
    const v: unknown = JSON.parse(text);
    return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

export function createLocalPusher({ port = 6241, host = '127.0.0.1', log }: { port?: number; host?: string; log?: (message: string) => void } = {}) {
  const channels = new Map<string, Set<WebSocket>>();
  const stats: Stats = { connectionsOpened: 0, connectionsClosed: 0, eventsPublished: 0, deliveries: 0 };
  let socketSeq = 0;
  const send = (ws: WebSocket, msg: unknown) => {
    if (ws.readyState === 1) ws.send(JSON.stringify(msg));
  };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? host}`);
    if (req.method === 'GET' && url.pathname === '/stats') {
      const active = [...wss.clients].filter((c) => c.readyState === 1).length;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ...stats, activeConnections: active, channels: Object.fromEntries([...channels].map(([n, m]) => [n, m.size])) }));
      return;
    }
    if (req.method === 'POST' && /^\/apps\/[^/]+\/events$/.test(url.pathname)) {
      let body = '';
      req.on('data', (c: Buffer) => {
        body += c.toString();
      });
      req.on('end', () => {
        const msg = safeJson(body);
        const name = typeof msg['name'] === 'string' ? msg['name'] : '';
        const targets = typeof msg['channel'] === 'string' ? [msg['channel']] : Array.isArray(msg['channels']) ? msg['channels'].filter((c): c is string => typeof c === 'string') : [];
        if (!name) {
          res.writeHead(400).end('{"error":"bad request"}');
          return;
        }
        stats.eventsPublished += 1;
        for (const ch of targets) {
          for (const ws of channels.get(ch) ?? []) {
            send(ws, { event: name, channel: ch, data: msg['data'] });
            stats.deliveries += 1;
          }
        }
        log?.(`event ${name} -> ${targets.join(',')}`);
        res.writeHead(200, { 'Content-Type': 'application/json' }).end('{}');
      });
      return;
    }
    res.writeHead(404).end();
  });

  const wss = new WebSocketServer({ server });
  wss.on('connection', (ws, req) => {
    if (!/^\/app\/[^/?]+/.test(req.url ?? '')) {
      ws.close(4001, 'Invalid app path');
      return;
    }
    stats.connectionsOpened += 1;
    socketSeq += 1;
    send(ws, { event: 'pusher:connection_established', data: JSON.stringify({ socket_id: `${socketSeq}.${socketSeq * 7919}`, activity_timeout: 120 }) });
    ws.on('message', (raw: Buffer) => {
      const msg = safeJson(raw.toString());
      const data = typeof msg['data'] === 'string' ? safeJson(msg['data']) : ((msg['data'] as Record<string, unknown> | undefined) ?? {});
      const channel = typeof data['channel'] === 'string' ? data['channel'] : null;
      if (msg['event'] === 'pusher:subscribe' && channel) {
        const members = channels.get(channel) ?? new Set<WebSocket>();
        members.add(ws);
        channels.set(channel, members);
        send(ws, { event: 'pusher_internal:subscription_succeeded', channel, data: '{}' });
      } else if (msg['event'] === 'pusher:unsubscribe' && channel) {
        channels.get(channel)?.delete(ws);
      } else if (msg['event'] === 'pusher:ping') {
        send(ws, { event: 'pusher:pong', data: '{}' });
      }
    });
    ws.on('close', () => {
      stats.connectionsClosed += 1;
      for (const [name, members] of channels) {
        members.delete(ws);
        if (members.size === 0) channels.delete(name);
      }
    });
  });

  return {
    stats,
    listen: () =>
      new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => resolve());
      }),
    close: () =>
      new Promise<void>((resolve) => {
        for (const c of wss.clients) c.terminate();
        wss.close(() => server.close(() => resolve()));
      }),
  };
}
