const mongoose = require('mongoose');

// Mongoose 8: promise-only API. The legacy options (useNewUrlParser,
// useUnifiedTopology, useCreateIndex, useFindAndModify) were removed and
// must not be passed; callbacks are no longer supported.
mongoose.set('strictQuery', true);

async function connectDB(uri) {
  if (typeof uri !== 'string' || uri.trim() === '') {
    throw new Error('MONGODB_URI is not set');
  }
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  return mongoose.connection;
}

async function disconnectDB() {
  await mongoose.disconnect();
}

module.exports = { connectDB, disconnectDB };
