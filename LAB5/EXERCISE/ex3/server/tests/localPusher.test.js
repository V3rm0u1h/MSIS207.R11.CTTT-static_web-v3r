const WebSocket = require('ws');
const { createLocalPusher } = require('../src/dev/localPusher');
const { createPusher } = require('../src/config/pusher');

const PORT = 6111;
let lp;
beforeAll(async () => {
  lp = createLocalPusher({ port: PORT });
  await lp.listen();
});
afterAll(async () => { await lp.close(); });

const nextMsg = (ws) => new Promise((resolve) => ws.once('message', (m) => resolve(JSON.parse(m))));

test('pusher server SDK -> local server -> subscribed websocket client', async () => {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/app/local-key?protocol=7&client=js`);
  const established = await nextMsg(ws);
  expect(established.event).toBe('pusher:connection_established');
  ws.send(JSON.stringify({ event: 'pusher:subscribe', data: { channel: 'room-general' } }));
  expect((await nextMsg(ws)).event).toBe('pusher_internal:subscription_succeeded');

  const server = createPusher({
    PUSHER_APP_ID: 'local', PUSHER_KEY: 'local-key', PUSHER_SECRET: 's', PUSHER_CLUSTER: 'local',
    PUSHER_HOST: '127.0.0.1', PUSHER_PORT: String(PORT), PUSHER_USE_TLS: 'false',
  });
  const incoming = nextMsg(ws);
  await server.trigger('room-general', 'chat-message', { _id: 'abc', text: 'hi' });
  const msg = await incoming;
  expect(msg).toMatchObject({ event: 'chat-message', channel: 'room-general' });
  expect(JSON.parse(msg.data)).toEqual({ _id: 'abc', text: 'hi' });

  const stats = await (await fetch(`http://127.0.0.1:${PORT}/stats`)).json();
  expect(stats).toMatchObject({ activeConnections: 1, channels: { 'room-general': 1 }, deliveries: 1 });
  ws.close();
});
