require('dotenv').config();
const { connectDB, disconnectDB } = require('../config/db');
const { seedReels } = require('./seedReels');

(async () => {
  try {
    await connectDB(process.env.MONGODB_URI);
    const inserted = await seedReels();
    console.log(`Seed complete (${inserted} new reels).`);
  } catch (err) {
    console.error('Seed failed:', err.message);
    process.exitCode = 1;
  } finally {
    await disconnectDB();
  }
})();
