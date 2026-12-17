const mongoose = require('mongoose');
const AppealSignature = require('../models/AppealSignature');
const EvidenceReel = require('../models/EvidenceReel');

// Mongoose 8: promise-only API. The legacy options (useNewUrlParser,
// useUnifiedTopology, useCreateIndex, useFindAndModify) were removed.
mongoose.set('strictQuery', true);

async function connectDB(uri) {
  if (typeof uri !== 'string' || uri.trim() === '') {
    throw new Error('MONGODB_URI is not set');
  }
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  // autoIndex builds indexes in the background; the unique signature index
  // is a correctness guard, so wait until it really exists before serving.
  await Promise.all([AppealSignature.init(), EvidenceReel.init()]);
  return mongoose.connection;
}

async function disconnectDB() {
  await mongoose.disconnect();
}

module.exports = { connectDB, disconnectDB };
