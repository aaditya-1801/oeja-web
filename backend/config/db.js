import mongoose from 'mongoose';
import logger from '../utils/logger.js';
import { seedOejaScanData } from '../scripts/seed-oejascan.js';

const connectDB = async () => {
  try {
    // This connects to the URI we defined in the .env file
    const conn = await mongoose.connect(process.env.MONGO_URI);
    logger.info('MongoDB connected', { host: conn.connection.host });

    // Seed default OejaScan platform entities (services, pricing, rules, sample files)
    try {
      await seedOejaScanData();
    } catch (seedErr) {
      logger.warn('OejaScan seeder notice:', { message: seedErr.message });
    }

    // ── Post-connect event handlers ─────────────────────────────────────────
    // The initial connect() call above is caught by the try/catch below, but
    // errors that occur *after* a successful connection (network blips, replica
    // set failovers) are only surfaced via the 'error' event on the connection
    // object. Without this handler those errors are unhandled and can crash the
    // process or — worse — be silently swallowed.
    mongoose.connection.on('error', (err) => {
      logger.error('MongoDB connection error (post-connect)', { error: err });
    });

    mongoose.connection.on('disconnected', () => {
      logger.warn('MongoDB disconnected — attempting to reconnect...');
    });

    mongoose.connection.on('reconnected', () => {
      logger.info('MongoDB reconnected successfully');
    });

  } catch (error) {
    logger.error('Failed to connect to MongoDB', { error });
    // Exit process with failure so the process manager can restart the server.
    process.exit(1);
  }
};

export default connectDB;