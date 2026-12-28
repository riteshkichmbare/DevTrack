import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import { env } from './config/env.js';
import apiRouter from './routes/index.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1); // Render runs behind a proxy
  app.use(helmet());
  app.use(cors({ origin: env.CLIENT_URL, credentials: true }));

  // GitHub webhooks need the RAW body for signature verification,
  // so mount that route here, BEFORE express.json(), in Month 2:
  // app.post('/api/v1/webhooks/github', express.raw({ type: 'application/json' }), githubWebhookHandler);

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(
    '/api',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 300,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      skip: () => env.NODE_ENV === 'test', // a test file makes hundreds of requests from one "IP"
    }),
  );

  app.use('/api/v1', apiRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
