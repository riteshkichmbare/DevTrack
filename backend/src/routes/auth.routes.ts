import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  changePassword,
  deleteMe,
  forgotPassword,
  googleCallback,
  googleStart,
  login,
  logout,
  me,
  register,
  resetPassword,
  updateMe,
} from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { env } from '../config/env.js';
import {
  changePasswordSchema,
  deleteAccountSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
} from '../validators/auth.validators.js';

// Stricter limit on credential endpoints to slow down password guessing and email spam.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.NODE_ENV === 'test',
  message: {
    success: false,
    error: { code: 'TOO_MANY_REQUESTS', message: 'Too many attempts, please try again in 15 minutes' },
  },
});

const router = Router();

router.post('/register', authLimiter, validate({ body: registerSchema }), asyncHandler(register));
router.post('/login', authLimiter, validate({ body: loginSchema }), asyncHandler(login));
router.post('/logout', logout);
router.get('/me', requireAuth, asyncHandler(me));
router.patch('/me', requireAuth, validate({ body: updateProfileSchema }), asyncHandler(updateMe));
router.post(
  '/change-password',
  authLimiter, // it checks a password, so it gets the same guessing protection as login
  requireAuth,
  validate({ body: changePasswordSchema }),
  asyncHandler(changePassword),
);
// authLimiter: it checks a password, so it gets the same guessing protection as login.
router.delete('/me', authLimiter, requireAuth, validate({ body: deleteAccountSchema }), asyncHandler(deleteMe));

router.post('/forgot-password', authLimiter, validate({ body: forgotPasswordSchema }), asyncHandler(forgotPassword));
router.post('/reset-password', authLimiter, validate({ body: resetPasswordSchema }), asyncHandler(resetPassword));

// Browser navigations (not fetch calls): they answer with redirects.
router.get('/google', googleStart);
router.get('/google/callback', asyncHandler(googleCallback));

export default router;
