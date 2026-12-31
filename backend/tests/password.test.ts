import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { UserModel } from '../src/models/user.model.js';
import { AUTH_COOKIE_NAME } from '../src/utils/authCookie.js';
import { signToken } from '../src/utils/jwt.js';
import { mailer, type EmailMessage } from '../src/utils/mailer.js';
import { useTestDatabase } from './helpers/db.js';
import { signUp } from './helpers/users.js';

const app = createApp();
useTestDatabase('password');

const URL = '/api/v1/auth/change-password';
const login = (email: string, password: string) => request(app).post('/api/v1/auth/login').send({ email, password });

function captureEmails() {
  const sent: EmailMessage[] = [];
  vi.spyOn(mailer, 'send').mockImplementation(async (msg) => {
    sent.push(msg);
  });
  return sent;
}

describe('POST /api/v1/auth/change-password', () => {
  it('requires login', async () => {
    const res = await request(app).post(URL).send({ currentPassword: 'Secret123', newPassword: 'NewSecret456' });
    expect(res.status).toBe(401);
  });

  it('changes the password after checking the current one, and emails the user', async () => {
    const alice = await signUp(app, 'Alice');
    const sent = captureEmails();

    const res = await alice.agent.post(URL).send({ currentPassword: 'Secret123', newPassword: 'NewSecret456' });

    expect(res.status).toBe(200);
    expect((await login(alice.email, 'Secret123')).status).toBe(401);
    expect((await login(alice.email, 'NewSecret456')).status).toBe(200);
    expect(sent.some((m) => m.to === alice.email && m.subject.includes('was changed'))).toBe(true);
  });

  it('rejects a wrong current password under that field, and keeps the old password', async () => {
    const alice = await signUp(app, 'Alice');

    const res = await alice.agent.post(URL).send({ currentPassword: 'Wrong1234', newPassword: 'NewSecret456' });

    expect(res.status).toBe(400);
    expect(res.body.error.details[0]).toMatchObject({ path: ['currentPassword'], message: 'Incorrect password' });
    expect((await login(alice.email, 'Secret123')).status).toBe(200);
  });

  it('asks for the current password when it is missing', async () => {
    const alice = await signUp(app, 'Alice');
    const res = await alice.agent.post(URL).send({ newPassword: 'NewSecret456' });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toEqual(['currentPassword']);
  });

  it.each([
    ['too short', 'Ab1'],
    ['no number', 'onlyletters'],
    ['no letter', '1234567890'],
    ['longer than 72 characters', `a1${'x'.repeat(71)}`],
  ])('rejects a new password that is %s', async (_label, newPassword) => {
    const alice = await signUp(app, 'Alice');
    const res = await alice.agent.post(URL).send({ currentPassword: 'Secret123', newPassword });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toEqual(['newPassword']);
  });

  it('rejects a new password equal to the current one', async () => {
    const alice = await signUp(app, 'Alice');
    const res = await alice.agent.post(URL).send({ currentPassword: 'Secret123', newPassword: 'Secret123' });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0]).toMatchObject({ path: ['newPassword'], message: 'New password must be different from your current one' });
  });

  it('rejects a new password that is the account email', async () => {
    const alice = await signUp(app, 'Alice1');
    const res = await alice.agent.post(URL).send({ currentPassword: 'Secret123', newPassword: 'ALICE1@example.com' });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toEqual(['newPassword']);
  });

  it('keeps this session logged in but logs out older sessions', async () => {
    const alice = await signUp(app, 'Alice');
    const oldToken = signToken(alice.id); // another device, logged in before the change
    await new Promise((r) => setTimeout(r, 1100)); // JWT times are whole seconds

    const res = await alice.agent.post(URL).send({ currentPassword: 'Secret123', newPassword: 'NewSecret456' });
    expect(res.status).toBe(200);

    expect((await alice.agent.get('/api/v1/auth/me')).status).toBe(200);
    const other = await request(app).get('/api/v1/auth/me').set('Cookie', `${AUTH_COOKIE_NAME}=${oldToken}`);
    expect(other.status).toBe(401);
  });

  it('tells Google-only accounts to set a password by email instead', async () => {
    const alice = await signUp(app, 'Alice');
    await UserModel.updateOne({ _id: alice.id }, { $unset: { passwordHash: 1 } });

    const res = await alice.agent.post(URL).send({ currentPassword: 'anything1', newPassword: 'NewSecret456' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('NO_PASSWORD');
  });
});

describe('GET /api/v1/auth/me hasPassword', () => {
  it('is true for email accounts and false for Google-only ones', async () => {
    const alice = await signUp(app, 'Alice');
    expect((await alice.agent.get('/api/v1/auth/me')).body.data.user.hasPassword).toBe(true);

    await UserModel.updateOne({ _id: alice.id }, { $unset: { passwordHash: 1 } });
    expect((await alice.agent.get('/api/v1/auth/me')).body.data.user.hasPassword).toBe(false);
  });
});
