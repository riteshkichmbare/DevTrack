import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { MembershipModel } from '../src/models/membership.model.js';
import { OrganizationModel } from '../src/models/organization.model.js';
import { UserModel } from '../src/models/user.model.js';
import { AUTH_COOKIE_NAME, OAUTH_STATE_COOKIE_NAME } from '../src/utils/authCookie.js';
import { google } from '../src/utils/google.js';
import { signToken } from '../src/utils/jwt.js';
import { mailer, type EmailMessage } from '../src/utils/mailer.js';

const app = createApp();
let mongo: MongoMemoryServer | undefined;

// Optional: set MONGODB_TEST_URI to run against an existing MongoDB (e.g. a local
// mongodb://127.0.0.1:27017/devtrack_test) when the in-memory server can't start.
// The test database is dropped afterwards, so never point it at real data.
const externalTestUri = process.env.MONGODB_TEST_URI;

const validUser = { name: 'Shreya', email: 'shreya@example.com', password: 'Secret123' };

function getAuthCookie(res: request.Response): string | undefined {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  return raw?.find((c) => c.startsWith(`${AUTH_COOKIE_NAME}=`));
}

beforeAll(async () => {
  if (externalTestUri) {
    await mongoose.connect(externalTestUri);
  } else {
    mongo = await MongoMemoryServer.create();
    await mongoose.connect(mongo.getUri());
  }
  await UserModel.init(); // make sure the unique email index exists
}, 120_000); // first run downloads a MongoDB binary

afterAll(async () => {
  if (externalTestUri) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await mongo?.stop();
});

beforeEach(async () => {
  await UserModel.deleteMany({});
  await OrganizationModel.deleteMany({});
  await MembershipModel.deleteMany({});
});

describe('POST /api/v1/auth/register', () => {
  it('creates a user, sets an httpOnly cookie and never returns the password hash', async () => {
    const res = await request(app).post('/api/v1/auth/register').send(validUser);

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user).toMatchObject({ name: 'Shreya', email: 'shreya@example.com' });
    expect(res.body.data.user.id).toBeTypeOf('string');
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
    expect(res.body.data.user).not.toHaveProperty('password');

    const cookie = getAuthCookie(res);
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/HttpOnly/i);
  });

  it('stores the password hashed, not as plain text', async () => {
    await request(app).post('/api/v1/auth/register').send(validUser);
    const stored = await UserModel.findOne({ email: validUser.email }).select('+passwordHash');

    expect(stored?.passwordHash).toBeDefined();
    expect(stored?.passwordHash).not.toBe(validUser.password);
    expect(stored?.passwordHash).toMatch(/^\$2[aby]\$/); // bcrypt format
  });

  it('normalizes the email to lowercase', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...validUser, email: '  Shreya@Example.COM ' });

    expect(res.status).toBe(201);
    expect(res.body.data.user.email).toBe('shreya@example.com');
  });

  it('returns 409 when the email is already registered', async () => {
    await request(app).post('/api/v1/auth/register').send(validUser);
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...validUser, email: 'SHREYA@example.com' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it.each([
    ['invalid email', { ...validUser, email: 'not-an-email' }],
    ['email without a domain ending', { ...validUser, email: 'shreya@example' }],
    ['email with two dots in a row', { ...validUser, email: 'shreya..d@example.com' }],
    ['email with spaces inside', { ...validUser, email: 'shreya d@example.com' }],
    ['email longer than 254 characters', { ...validUser, email: `${'a'.repeat(250)}@example.com` }],
    ['empty email', { ...validUser, email: '' }],
    ['short password', { ...validUser, password: 'short' }],
    ['password without a number', { ...validUser, password: 'onlyletters' }],
    ['password without a letter', { ...validUser, password: '1234567890' }],
    ['password that is the email', { ...validUser, email: 'shreya1@example.com', password: 'Shreya1@example.com' }],
    ['missing name', { email: validUser.email, password: validUser.password }],
  ])('returns 400 for %s', async (_label, body) => {
    const res = await request(app).post('/api/v1/auth/register').send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /api/v1/auth/register with first name, last name and organization', () => {
  const signUp = { firstName: 'Shreya', lastName: 'Darji', organizationName: 'Acme Labs', email: 'shreya@example.com', password: 'Secret123' };

  it('saves the full name and creates the organization with the new user as owner', async () => {
    const res = await request(app).post('/api/v1/auth/register').send(signUp);

    expect(res.status).toBe(201);
    expect(res.body.data.user.name).toBe('Shreya Darji');

    const org = await OrganizationModel.findOne({ name: 'Acme Labs' });
    expect(org).not.toBeNull();
    expect(org!.slug).toBe('acme-labs');
    const membership = await MembershipModel.findOne({ organization: org!._id });
    expect(membership?.role).toBe('owner');
    expect(String(membership?.user)).toBe(res.body.data.user.id);
    // It is their current organization, so the app opens it right after sign-up.
    expect(res.body.data.user.lastOrganizationId).toBe(String(org!._id));
  });

  it('trims the names', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({ ...signUp, firstName: '  Shreya ', lastName: ' Darji  ' });

    expect(res.body.data.user.name).toBe('Shreya Darji');
  });

  it('signs up without an organization (joining through an invitation)', async () => {
    const { organizationName: _skip, ...invited } = signUp;
    const res = await request(app).post('/api/v1/auth/register').send(invited);

    expect(res.status).toBe(201);
    expect(res.body.data.user.name).toBe('Shreya Darji');
    expect(res.body.data.user.lastOrganizationId ?? null).toBeNull();
    expect(await OrganizationModel.countDocuments()).toBe(0);
  });

  it.each([
    ['missing first name', { ...signUp, firstName: undefined }, 'firstName'],
    ['missing last name', { ...signUp, lastName: undefined }, 'lastName'],
    ['blank last name', { ...signUp, lastName: '   ' }, 'lastName'],
    ['first name over 30 characters', { ...signUp, firstName: 'a'.repeat(31) }, 'firstName'],
    ['names over 50 characters together', { ...signUp, firstName: 'a'.repeat(30), lastName: 'b'.repeat(30) }, 'lastName'],
    ['organization name of 1 character', { ...signUp, organizationName: 'A' }, 'organizationName'],
  ])('returns 400 for %s, on that field', async (_label, body, field) => {
    const res = await request(app).post('/api/v1/auth/register').send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(JSON.stringify(res.body.error.details)).toContain(field);
    expect(await UserModel.countDocuments()).toBe(0);
  });

  it('creates neither the account nor an organization when the email is taken', async () => {
    await request(app).post('/api/v1/auth/register').send(signUp);
    const res = await request(app).post('/api/v1/auth/register').send({ ...signUp, organizationName: 'Second Org' });

    expect(res.status).toBe(409);
    expect(await OrganizationModel.countDocuments({ name: 'Second Org' })).toBe(0);
  });

  it('removes the new account if the organization cannot be created', async () => {
    const spy = vi.spyOn(OrganizationModel, 'create').mockRejectedValueOnce(new Error('database down'));
    const res = await request(app).post('/api/v1/auth/register').send(signUp);
    spy.mockRestore();

    expect(res.status).toBe(500);
    expect(await UserModel.countDocuments({ email: signUp.email })).toBe(0);
  });
});

describe('POST /api/v1/auth/login', () => {
  beforeEach(async () => {
    await request(app).post('/api/v1/auth/register').send(validUser);
  });

  it('logs in with the correct password and sets the cookie', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: validUser.email, password: validUser.password });

    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe(validUser.email);
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
    expect(getAuthCookie(res)).toBeDefined();
  });

  it('returns 401 for a wrong password', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: validUser.email, password: 'WrongPassword1' });

    expect(res.status).toBe(401);
    expect(res.body.error).toMatchObject({ code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' });
    expect(getAuthCookie(res)).toBeUndefined();
  });

  it('returns 401 with the same message for an unknown email', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@example.com', password: validUser.password });

    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Invalid email or password');
  });
});

describe('GET /api/v1/auth/me', () => {
  it('returns the logged-in user when the cookie is present', async () => {
    const agent = request.agent(app); // keeps cookies between requests, like a browser
    await agent.post('/api/v1/auth/register').send(validUser);

    const res = await agent.get('/api/v1/auth/me');

    expect(res.status).toBe(200);
    expect(res.body.data.user).toMatchObject({ name: 'Shreya', email: 'shreya@example.com' });
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
  });

  it('returns 401 without a cookie', async () => {
    const res = await request(app).get('/api/v1/auth/me');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('returns 401 for a tampered token', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send(validUser);
    const token = getAuthCookie(reg)!.split(';')[0]!.split('=')[1]!;
    const tampered = token.slice(0, -2) + (token.endsWith('aa') ? 'bb' : 'aa');

    const res = await request(app).get('/api/v1/auth/me').set('Cookie', `${AUTH_COOKIE_NAME}=${tampered}`);

    expect(res.status).toBe(401);
  });

  it('returns 401 when the user in a valid token no longer exists', async () => {
    const token = signToken(new mongoose.Types.ObjectId().toString());

    const res = await request(app).get('/api/v1/auth/me').set('Cookie', `${AUTH_COOKIE_NAME}=${token}`);

    expect(res.status).toBe(401);
  });
});

describe('POST /api/v1/auth/logout', () => {
  it('clears the cookie so /me returns 401 afterwards', async () => {
    const agent = request.agent(app);
    await agent.post('/api/v1/auth/register').send(validUser);
    expect((await agent.get('/api/v1/auth/me')).status).toBe(200);

    const res = await agent.post('/api/v1/auth/logout');
    expect(res.status).toBe(200);
    expect(getAuthCookie(res)).toMatch(/Expires=Thu, 01 Jan 1970/);

    expect((await agent.get('/api/v1/auth/me')).status).toBe(401);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Captures emails instead of sending them, and returns the reset token from the last reset email. */
function captureEmails() {
  const sent: EmailMessage[] = [];
  vi.spyOn(mailer, 'send').mockImplementation(async (msg) => {
    sent.push(msg);
  });
  return {
    sent,
    resetToken: () => [...sent].reverse().find((m) => m.subject.includes('Reset'))?.text.match(/token=([a-f0-9]{64})/)?.[1],
  };
}

describe('POST /api/v1/auth/forgot-password', () => {
  it('emails a reset link when the account exists', async () => {
    await request(app).post('/api/v1/auth/register').send(validUser);
    const emails = captureEmails();

    const res = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'SHREYA@example.com' });

    expect(res.status).toBe(200);
    expect(emails.sent).toHaveLength(1);
    expect(emails.sent[0]!.to).toBe(validUser.email);
    expect(emails.resetToken()).toBeDefined();
  });

  it('stores only a hash of the token, never the token itself', async () => {
    await request(app).post('/api/v1/auth/register').send(validUser);
    const emails = captureEmails();
    await request(app).post('/api/v1/auth/forgot-password').send({ email: validUser.email });

    const stored = await UserModel.findOne({ email: validUser.email }).select('+passwordResetTokenHash');
    expect(stored?.passwordResetTokenHash).toBeDefined();
    expect(stored?.passwordResetTokenHash).not.toBe(emails.resetToken());
  });

  it('gives the same answer for an unknown email and sends nothing', async () => {
    const emails = captureEmails();
    await request(app).post('/api/v1/auth/register').send(validUser);
    const known = await request(app).post('/api/v1/auth/forgot-password').send({ email: validUser.email });
    const unknown = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'nobody@example.com' });

    expect(unknown.status).toBe(200);
    expect(unknown.body).toEqual(known.body);
    expect(emails.sent).toHaveLength(1); // only the known account got an email
  });

  it('returns 400 for an invalid email', async () => {
    const res = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'nope' });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/v1/auth/reset-password', () => {
  async function requestReset() {
    await request(app).post('/api/v1/auth/register').send(validUser);
    const emails = captureEmails();
    await request(app).post('/api/v1/auth/forgot-password').send({ email: validUser.email });
    return { token: emails.resetToken()!, emails };
  }

  it('sets the new password: the new one works and the old one does not', async () => {
    const { token, emails } = await requestReset();

    const res = await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'NewSecret456' });
    expect(res.status).toBe(200);
    expect(emails.sent.some((m) => m.subject.includes('was changed'))).toBe(true);

    const oldLogin = await request(app).post('/api/v1/auth/login').send({ email: validUser.email, password: validUser.password });
    const newLogin = await request(app).post('/api/v1/auth/login').send({ email: validUser.email, password: 'NewSecret456' });
    expect(oldLogin.status).toBe(401);
    expect(newLogin.status).toBe(200);
  });

  it('works only once', async () => {
    const { token } = await requestReset();
    await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'NewSecret456' });

    const second = await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'Another789' });
    expect(second.status).toBe(400);
    expect(second.body.error.code).toBe('INVALID_RESET_TOKEN');
  });

  it('rejects an expired token', async () => {
    const { token } = await requestReset();
    await UserModel.updateOne({ email: validUser.email }, { passwordResetExpires: new Date(Date.now() - 1000) });

    const res = await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'NewSecret456' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_RESET_TOKEN');
  });

  it('rejects a made-up token', async () => {
    await requestReset();
    const res = await request(app).post('/api/v1/auth/reset-password').send({ token: 'a'.repeat(64), password: 'NewSecret456' });
    expect(res.status).toBe(400);
  });

  it('logs out sessions that started before the reset', async () => {
    const agent = request.agent(app);
    await agent.post('/api/v1/auth/register').send(validUser);
    const emails = captureEmails();
    await agent.post('/api/v1/auth/forgot-password').send({ email: validUser.email });

    // Pretend the old session was created a while ago (JWT times are in whole seconds).
    const oldToken = signToken((await UserModel.findOne({ email: validUser.email }))!.id);
    await new Promise((r) => setTimeout(r, 1100));
    await request(app).post('/api/v1/auth/reset-password').send({ token: emails.resetToken(), password: 'NewSecret456' });

    const res = await request(app).get('/api/v1/auth/me').set('Cookie', `${AUTH_COOKIE_NAME}=${oldToken}`);
    expect(res.status).toBe(401);
  });

  it('returns 400 when the new password has no number', async () => {
    const { token } = await requestReset();
    const res = await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'onlyletters' });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].message).toBe('Password must include a letter and a number');
  });

  it('returns 400 when the new password is the account email', async () => {
    await request(app).post('/api/v1/auth/register').send({ ...validUser, email: 'shreya1@example.com' });
    const emails = captureEmails();
    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'shreya1@example.com' });
    const res = await request(app).post('/api/v1/auth/reset-password').send({ token: emails.resetToken(), password: 'shreya1@example.com' });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toEqual(['password']);
  });

  it('returns 400 when the new password is too short', async () => {
    const { token } = await requestReset();
    const res = await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('Continue with Google', () => {
  const profile = {
    googleId: 'google-123',
    email: 'shreya@example.com',
    emailVerified: true,
    name: 'Shreya G',
    avatarUrl: 'https://example.com/avatar.png',
  };

  beforeEach(() => {
    env.GOOGLE_CLIENT_ID = 'test-client-id';
    env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
  });

  afterEach(() => {
    env.GOOGLE_CLIENT_ID = undefined;
    env.GOOGLE_CLIENT_SECRET = undefined;
  });

  /** Runs the whole redirect flow with Google faked out, and returns the callback response. */
  async function signInWithGoogle(fakeProfile = profile) {
    vi.spyOn(google, 'getAuthUrl').mockImplementation((state) => `https://accounts.google.test/?state=${state}`);
    vi.spyOn(google, 'getProfile').mockResolvedValue(fakeProfile);
    const agent = request.agent(app);

    const start = await agent.get('/api/v1/auth/google');
    const state = new URL(start.headers.location!).searchParams.get('state');
    const callback = await agent.get(`/api/v1/auth/google/callback?code=fake-code&state=${state}`);
    return { start, callback, agent };
  }

  it('redirects to Google with a state value and sets the state cookie', async () => {
    const { start } = await signInWithGoogle();
    expect(start.status).toBe(302);
    expect(start.headers.location).toMatch(/^https:\/\/accounts\.google\.test\/\?state=[a-f0-9]{32}$/);
    expect(String(start.headers['set-cookie'])).toContain(`${OAUTH_STATE_COOKIE_NAME}=`);
  });

  it('creates a new user, logs them in and redirects to the app', async () => {
    const { callback, agent } = await signInWithGoogle();

    expect(callback.status).toBe(302);
    expect(callback.headers.location).toBe(`${env.CLIENT_URL}/app`);
    const me = await agent.get('/api/v1/auth/me');
    expect(me.body.data.user).toMatchObject({ name: 'Shreya G', email: 'shreya@example.com', avatarUrl: profile.avatarUrl });
    expect(me.body.data.user).not.toHaveProperty('googleId');
  });

  it('links Google to an existing email account instead of creating a duplicate', async () => {
    await request(app).post('/api/v1/auth/register').send(validUser);
    await signInWithGoogle();

    expect(await UserModel.countDocuments()).toBe(1);
    const user = await UserModel.findOne({ email: validUser.email }).select('+googleId');
    expect(user?.googleId).toBe('google-123');
    expect(user?.name).toBe('Shreya'); // keeps the name they chose
  });

  it('a Google-only user cannot log in with a password', async () => {
    await signInWithGoogle();
    const res = await request(app).post('/api/v1/auth/login').send({ email: profile.email, password: 'anything123' });
    expect(res.status).toBe(401);
  });

  it('rejects a callback whose state does not match (login CSRF)', async () => {
    vi.spyOn(google, 'getProfile').mockResolvedValue(profile);
    const agent = request.agent(app);
    vi.spyOn(google, 'getAuthUrl').mockReturnValue('https://accounts.google.test/');
    await agent.get('/api/v1/auth/google');

    const res = await agent.get('/api/v1/auth/google/callback?code=fake-code&state=wrong');
    expect(res.headers.location).toBe(`${env.CLIENT_URL}/login?error=google_failed`);
    expect(google.getProfile).not.toHaveBeenCalled();
  });

  it('rejects Google accounts with an unverified email', async () => {
    const { callback } = await signInWithGoogle({ ...profile, emailVerified: false });
    expect(callback.headers.location).toBe(`${env.CLIENT_URL}/login?error=google_email_unverified`);
    expect(await UserModel.countDocuments()).toBe(0);
  });

  it('sends the user back to login when they cancel on Google', async () => {
    const res = await request(app).get('/api/v1/auth/google/callback?error=access_denied');
    expect(res.headers.location).toBe(`${env.CLIENT_URL}/login?error=google_cancelled`);
  });

  it('reports when Google sign-in is not configured', async () => {
    env.GOOGLE_CLIENT_ID = undefined;
    const res = await request(app).get('/api/v1/auth/google');
    expect(res.headers.location).toBe(`${env.CLIENT_URL}/login?error=google_not_configured`);
  });
});
