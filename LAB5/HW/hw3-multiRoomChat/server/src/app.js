const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const mongoose = require('mongoose');
const messageRoutes = require('./routes/message.routes');
const { errorHandler, notFoundHandler } = require('./middleware/error.middleware');
const { buildCsp } = require('./config/csp');

// The built client (../../dist). In production one Express process serves the
// SPA and the API from the same origin, so the API needs no CORS.
const CLIENT_DIST = process.env.CLIENT_DIST || path.resolve(__dirname, '../../dist');

function createApp({ serveClient = process.env.SERVE_CLIENT === 'true' } = {}) {
  const app = express();
  app.disable('x-powered-by');
  // One proxy hop (Render/Fly edge, Vite proxy): req.ip is the client.
  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: buildCsp(),
      // Google sign-in uses a popup that must keep window.opener.
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    })
  );
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/v2/health', (req, res) => {
    const db = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
    res.json({ status: 'ok', db });
  });
  app.use(messageRoutes);
  app.use('/api', notFoundHandler);

  if (serveClient && fs.existsSync(path.join(CLIENT_DIST, 'index.html'))) {
    app.use(express.static(CLIENT_DIST, { index: false, maxAge: '1h' }));
    // SPA fallback for client-side routes only: GET, never /api, and never a
    // path with a file extension (a missing robots.txt or stale /assets/*.js
    // must be a 404, not index.html with 200).
    app.get(/^\/(?!api\/)[^.]*$/, (req, res) => res.sendFile(path.join(CLIENT_DIST, 'index.html')));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

module.exports = createApp();
module.exports.createApp = createApp;
