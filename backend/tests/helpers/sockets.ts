import { io as connectClient, type Socket as ClientSocket } from 'socket.io-client';
import request from 'supertest';
import type { Express } from 'express';

export type { ClientSocket };

/** Registers a user and returns their id and the raw auth cookie ("devtrack_token=..."). */
export async function registerWithCookie(app: Express, name: string) {
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({ name, email: `${name.toLowerCase()}@example.com`, password: 'Secret123' });
  if (res.status !== 201) throw new Error(`Could not register ${name}: ${res.status}`);
  const setCookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
  const cookie = setCookie.map((c) => c.split(';')[0]).find((c) => c?.startsWith('devtrack_token='));
  if (!cookie) throw new Error('No auth cookie');
  return { id: res.body.data.user.id as string, cookie };
}

/** Opens a socket to the test server; resolves once connected, rejects if the server refuses it. */
export function connectSocket(port: number, cookie?: string, origin?: string): Promise<ClientSocket> {
  return new Promise((resolve, reject) => {
    const socket = connectClient(`http://localhost:${port}`, {
      transports: ['websocket'],
      reconnection: false,
      extraHeaders: { ...(cookie ? { Cookie: cookie } : {}), ...(origin ? { Origin: origin } : {}) },
    });
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', (err) => {
      socket.close();
      reject(err);
    });
  });
}

/** Asks to join a project room and returns the server's answer. */
export function joinProject(socket: ClientSocket, projectId: string): Promise<{ ok: boolean }> {
  return new Promise((resolve) => socket.emit('project:join', projectId, resolve));
}

/** Resolves with the next `event` payload, or rejects after `ms`. */
export function nextEvent<T = unknown>(socket: ClientSocket, event: string, ms = 2000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`No ${event} within ${ms}ms`)), ms);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

/** Resolves true if `event` does NOT arrive within `ms`. */
export function noEvent(socket: ClientSocket, event: string, ms = 300): Promise<boolean> {
  return new Promise((resolve) => {
    const onEvent = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      resolve(true);
    }, ms);
    socket.once(event, onEvent);
  });
}
