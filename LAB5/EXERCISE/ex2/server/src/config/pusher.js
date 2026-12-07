const Pusher = require('pusher');

// Server-side Pusher client. Every value comes from process.env; returns null
// when any is missing so the API can run without broadcasting.
const REQUIRED = ['PUSHER_APP_ID', 'PUSHER_KEY', 'PUSHER_SECRET', 'PUSHER_CLUSTER'];

function missingPusherEnv(env = process.env) {
  return REQUIRED.filter((name) => !env[name]);
}

function createPusher(env = process.env) {
  if (missingPusherEnv(env).length > 0) return null;
  return new Pusher({
    appId: env.PUSHER_APP_ID,
    key: env.PUSHER_KEY,
    secret: env.PUSHER_SECRET,
    cluster: env.PUSHER_CLUSTER,
    useTLS: true,
  });
}

module.exports = { createPusher, missingPusherEnv };
