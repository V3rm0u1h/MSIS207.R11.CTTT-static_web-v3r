const mongoose = require('mongoose');

const notFoundHandler = (req, res) => {
  res.status(404).json({ error: 'Route not found' });
};

// Centralized error handler. Express 5 also routes rejected async handlers
// here, so a failing request never crashes the process.
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || err.status || 500;
  let message = err.message;

  if (err instanceof mongoose.Error.ValidationError) {
    statusCode = 400;
    message = Object.values(err.errors).map((e) => e.message).join('; ');
  } else if (err instanceof mongoose.Error.CastError) {
    statusCode = 400;
    message = `Invalid ${err.path}`;
  } else if (err?.code === 11000) {
    // Fallback: any duplicate-key error that a route did not handle itself.
    statusCode = 409;
    message = 'Duplicate record';
  } else if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Malformed JSON body';
  }

  if (statusCode >= 500) {
    console.error(err);
  }

  const response = { error: statusCode >= 500 ? 'Internal Server Error' : message };
  if (process.env.NODE_ENV === 'development' && statusCode >= 500) {
    response.stack = err.stack;
  }

  res.status(statusCode).json(response);
};

module.exports = { errorHandler, notFoundHandler };
