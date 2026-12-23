import { Router } from 'express';
import mongoose from 'mongoose';
import { sendSuccess } from './utils/apiResponse.js';

export const apiRouter = Router();

apiRouter.get('/health', (_req, res) => {
  sendSuccess(res, {
    status: 'ok',
    database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString(),
  });
});

// Module routers are mounted here as they are built, e.g.:
// apiRouter.use('/auth', authRouter);
// apiRouter.use('/organizations', organizationRouter);
