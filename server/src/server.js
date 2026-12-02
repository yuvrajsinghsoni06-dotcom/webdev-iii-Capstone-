import http from 'node:http';
import app from './app.js';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { initSocketServer } from './sockets/index.js';
import { rebuildTimerTimeouts } from './sockets/timer.js';

const server = http.createServer(app);
const io = initSocketServer(server);

async function start() {
  try {
    await connectDB(env.MONGODB_URI);
    console.log('Connected to MongoDB');
    await rebuildTimerTimeouts(io);
  } catch (err) {
    console.error('MongoDB connection failed:', err.message);
    if (env.NODE_ENV === 'production') {
      process.exit(1);
    }
    console.warn('Starting server without active DB connection (non-production mode)');
  }

  server.listen(env.PORT, () => {
    console.log(`StudyHub server listening on port ${env.PORT} (${env.NODE_ENV})`);
  });
}

start();
