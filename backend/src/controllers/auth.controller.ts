import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { UserModel } from '../models/user.model.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { clearAuthCookie, setAuthCookie } from '../utils/authCookie.js';
import { signToken } from '../utils/jwt.js';
import type { LoginInput, RegisterInput } from '../validators/auth.validators.js';

const BCRYPT_COST = 12;
const INVALID_CREDENTIALS = 'Invalid email or password';

// Compared against when the email is unknown, so a login takes the same time either way
// (otherwise response timing would reveal which emails are registered).
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', BCRYPT_COST);

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000;
}

export async function register(_req: Request, res: Response) {
  const { name, email, password } = res.locals.validated.body as RegisterInput;

  if (await UserModel.exists({ email })) {
    throw ApiError.conflict('An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

  let user;
  try {
    user = await UserModel.create({ name, email, passwordHash });
  } catch (err) {
    // Two registrations with the same email at the same moment: the unique index catches the second.
    if (isDuplicateKeyError(err)) throw ApiError.conflict('An account with this email already exists');
    throw err;
  }

  setAuthCookie(res, signToken(user.id));
  sendSuccess(res, { user }, 201);
}

export async function login(_req: Request, res: Response) {
  const { email, password } = res.locals.validated.body as LoginInput;

  const user = await UserModel.findOne({ email }).select('+passwordHash');
  const passwordMatches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);

  if (!user || !passwordMatches) {
    throw ApiError.unauthorized(INVALID_CREDENTIALS);
  }

  setAuthCookie(res, signToken(user.id));
  sendSuccess(res, { user });
}

export function logout(_req: Request, res: Response) {
  clearAuthCookie(res);
  sendSuccess(res, null);
}

export function me(req: Request, res: Response) {
  sendSuccess(res, { user: req.user });
}
