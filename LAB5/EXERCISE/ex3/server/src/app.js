const express = require('express');
const helmet = require('helmet');
const mongoose = require('mongoose');
const reelRoutes = require('./routes/reel.routes');
const messageRoutes = require('./routes/message.routes');
const { errorHandler, notFoundHandler } = require('./middleware/error.middleware');
const { endorseLimiter } = require('./middleware/rateLimit');

const app = express();

app.disable('x-powered-by');
app.use(helmet());
app.use(express.json({ limit: '10kb' }));

app.get('/api/v2/health', (req, res) => {
  const db = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
  res.json({ status: 'ok', db });
});

// Rate limit runs before the (unchanged) atomic endorse route.
app.patch('/api/v2/reels/:id/endorse', endorseLimiter);
app.use(reelRoutes);
app.use(messageRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
