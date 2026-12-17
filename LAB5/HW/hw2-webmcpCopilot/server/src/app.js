const express = require('express');
const helmet = require('helmet');
const mongoose = require('mongoose');
const reelRoutes = require('./routes/reel.routes');
const caseRoutes = require('./routes/case.routes');
const appealRoutes = require('./routes/appeal.routes');
const chatRoutes = require('./routes/chat.routes');
const { errorHandler, notFoundHandler } = require('./middleware/error.middleware');

const app = express();

app.disable('x-powered-by');
// One proxy hop in front (Vite dev proxy / hosting edge), so req.ip is the client.
app.set('trust proxy', 1);
app.use(helmet());
app.use(express.json({ limit: '10kb' }));

app.get('/api/v2/health', (req, res) => {
  const db = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
  res.json({ status: 'ok', db });
});

app.use(reelRoutes);
app.use(caseRoutes);
app.use(appealRoutes);
app.use(chatRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
