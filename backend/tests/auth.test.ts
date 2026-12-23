import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { UserModel } from '../src/models/user.model.js';
import { AUTH_COOKIE_NAME } from '../src/utils/authCookie.js';
import { signToken } from '../src/utils/jwt.js';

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
    ['short password', { ...validUser, password: 'short' }],
    ['missing name', { email: validUser.email, password: validUser.password }],
  ])('returns 400 for %s', async (_label, body) => {
    const res = await request(app).post('/api/v1/auth/register').send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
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
    expect(res.body.error.message).toBe('Invalid email or password');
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
