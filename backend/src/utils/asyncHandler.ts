import type { NextFunction, Request, RequestHandler, Response } from 'express';

/** Express 5 forwards rejected promises automatically; this keeps handlers typed and explicit. */
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
