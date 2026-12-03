import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { getDbStatus } from './config/db.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { apiRateLimiter } from './middleware/rateLimit.js';
import { UPLOADS_DIR } from './middleware/upload.js';
import authRoutes from './routes/auth.routes.js';
import bookmarkRoutes from './routes/bookmark.routes.js';
import messageRoutes from './routes/message.routes.js';
import resourceRoutes from './routes/resource.routes.js';
import roomRoutes from './routes/room.routes.js';
import searchRoutes from './routes/search.routes.js';

const app = express();

app.set('trust proxy', 1);
app.use(helmet());
app.use(
  cors({
    origin: env.CLIENT_ORIGIN,
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use('/api', apiRateLimiter);

app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    db: getDbStatus(),
  });
});

app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    setHeaders(res) {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', 'attachment');
    },
  })
);

app.use('/api/auth', authRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api', resourceRoutes);
app.use('/api', messageRoutes);
app.use('/api', searchRoutes);
app.use('/api/me', bookmarkRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
