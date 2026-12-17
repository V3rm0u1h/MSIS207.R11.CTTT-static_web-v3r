// Content-Security-Policy for the production single-origin deploy (Express
// serves the built SPA and the API). Sources are derived from the same env
// vars the client is built with, so nothing is hard-coded per environment:
//   VITE_FIREBASE_AUTH_DOMAIN  -> frame-src for the Google sign-in popup helper
//   VITE_PUSHER_CLUSTER        -> wss:// Pusher socket
//   VITE_PUSHER_HOST/PORT      -> self-hosted / local Pusher (dev stack)
//   VITE_FIREBASE_AUTH_EMULATOR_HOST -> local Auth Emulator (dev stack only)
function buildCsp(env = process.env) {
  const connect = ["'self'", 'https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com'];
  const frame = [];

  if (env.VITE_PUSHER_HOST) {
    connect.push(`ws://${env.VITE_PUSHER_HOST}:${env.VITE_PUSHER_PORT || 6001}`);
  } else if (env.VITE_PUSHER_CLUSTER) {
    connect.push(`wss://ws-${env.VITE_PUSHER_CLUSTER}.pusher.com`, `https://sockjs-${env.VITE_PUSHER_CLUSTER}.pusher.com`);
  }
  if (env.VITE_FIREBASE_AUTH_DOMAIN) frame.push(`https://${env.VITE_FIREBASE_AUTH_DOMAIN}`);
  if (env.VITE_FIREBASE_AUTH_EMULATOR_HOST && env.NODE_ENV !== 'production') {
    connect.push(`http://${env.VITE_FIREBASE_AUTH_EMULATOR_HOST}`);
    frame.push(`http://${env.VITE_FIREBASE_AUTH_EMULATOR_HOST}`);
  }

  return {
    useDefaults: true,
    directives: {
      'default-src': ["'self'"],
      'script-src': ["'self'", 'https://apis.google.com'],
      'connect-src': connect,
      'frame-src': frame.length > 0 ? frame : ["'none'"],
      'img-src': ["'self'", 'data:', 'https://lh3.googleusercontent.com'],
      'object-src': ["'none'"],
      'base-uri': ["'self'"],
    },
  };
}

module.exports = { buildCsp };
