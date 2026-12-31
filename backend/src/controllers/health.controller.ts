import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import { sendSuccess } from '../utils/apiResponse.js';
import { cacheStatus } from '../config/cache.js';

export function getHealth(_req: Request, res: Response) {
  sendSuccess(res, {
    status: 'ok',
    database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    cache: cacheStatus(),
    timestamp: new Date().toISOString(),
  });
}
