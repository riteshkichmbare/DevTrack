import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';

type Schemas = { body?: ZodType; params?: ZodType; query?: ZodType };

/** Validates request parts with Zod. Parsed values are stored on res.locals.validated. */
export const validate =
  (schemas: Schemas): RequestHandler =>
  (req, res, next) => {
    res.locals.validated = {
      body: schemas.body ? schemas.body.parse(req.body) : req.body,
      params: schemas.params ? schemas.params.parse(req.params) : req.params,
      query: schemas.query ? schemas.query.parse(req.query) : req.query,
    };
    next();
  };
