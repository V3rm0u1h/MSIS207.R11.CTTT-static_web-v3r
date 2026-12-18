// Copied from LAB5/HW/hw3-multiRoomChat (CommonJS -> ESM); LAB5 is unchanged.
// Development-only Pusher Channels server: the subset of the Pusher protocol
// used by `pusher` (server SDK, HTTP events API) and `pusher-js` (browser,
// WebSocket protocol 7). Lets the full realtime path run locally without
// cloud keys. Not for production: requests are not signature-verified.
import http from 'node:http';
import { WebSocketServer } from 'ws';

export function createLocalPusher({ port = 6001, host = '127.0.0.1', log = () => {} } = {}) {
  const channels = new Map(); // channel -> Set<ws>
  const stats = { connectionsOpened: 0, connectionsClosed: 0, eventsPublished: 0, deliveries: 0 };
  let socketSeq = 0;

  const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
  const leaveAll = (ws) => {
    for (const [name, members] of channels) {
      members.delete(ws);
      if (members.size === 0) channels.delete(name);
    }
  };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (req.method === 'GET' && url.pathname === '/stats') {
      const active = [...wss.clients].filter((c) => c.readyState === 1).length;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({
        ...stats,
        activeConnections: active,
        channels: Object.fromEntries([...channels].map(([n, m]) => [n, m.size])),
      }));
    }

    // HTTP events API used by the `pusher` server SDK: POST /apps/:id/events
    if (req.method === 'POST' && /^\/apps\/[^/]+\/events$/.test(url.pathname)) {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        try {
          const { name, channels: targets = [], channel, data } = JSON.parse(body);
          stats.eventsPublished += 1;
          for (const ch of channel ? [channel] : targets) {
            for (const ws of channels.get(ch) || []) {
              send(ws, { event: name, channel: ch, data });
              stats.deliveries += 1;
            }
          }
          log(`event ${name} -> ${(channel ? [channel] : targets).join(',')}`);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end('{}');
        } catch {
          res.writeHead(400);
          res.end('{"error":"bad request"}');
        }
      });
      return undefined;
    }

    res.writeHead(404);
    return res.end();
  });

  // pusher-js connects to ws://host:port/app/<key>?protocol=7...
  const wss = new WebSocketServer({ server, path: undefined });
  wss.on('connection', (ws, req) => {
    if (!/^\/app\/[^/?]+/.test(req.url)) return ws.close(4001, 'Invalid app path');
    stats.connectionsOpened += 1;
    const socketId = `${++socketSeq}.${Math.floor(Math.random() * 1e6)}`;
    send(ws, {
      event: 'pusher:connection_established',
      data: JSON.stringify({ socket_id: socketId, activity_timeout: 120 }),
    });

    ws.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(raw); } catch { return; }
      const data = typeof msg.data === 'string' ? safeJson(msg.data) : msg.data || {};
      if (msg.event === 'pusher:subscribe' && typeof data.channel === 'string') {
        if (!channels.has(data.channel)) channels.set(data.channel, new Set());
        channels.get(data.channel).add(ws);
        send(ws, { event: 'pusher_internal:subscription_succeeded', channel: data.channel, data: '{}' });
      } else if (msg.event === 'pusher:unsubscribe' && typeof data.channel === 'string') {
        channels.get(data.channel)?.delete(ws);
      } else if (msg.event === 'pusher:ping') {
        send(ws, { event: 'pusher:pong', data: '{}' });
      }
    });
    ws.on('close', () => {
      stats.connectionsClosed += 1;
      leaveAll(ws);
    });
  });

  return {
    stats,
    listen: () => new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => resolve({ host, port }));
    }),
    close: () => new Promise((resolve) => {
      for (const c of wss.clients) c.terminate();
      wss.close(() => server.close(() => resolve()));
    }),
  };
}

function safeJson(text) {
  try { return JSON.parse(text); } catch { return {}; }
}

