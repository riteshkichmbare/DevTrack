import type { Server as HttpServer } from 'node:http';
import type { Request } from 'express';
import { parse as parseCookie } from 'cookie';
import { isValidObjectId } from 'mongoose';
import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { MembershipModel } from '../models/membership.model.js';
import { ProjectModel } from '../models/project.model.js';
import { AUTH_COOKIE_NAME } from '../utils/authCookie.js';
import { logger } from '../utils/logger.js';
import { userFromToken } from '../utils/session.js';

/**
 * Live updates. Every socket is authenticated with the same cookie as the REST API and sits in
 * `user:<id>` (its notifications). While a project page is open it also joins `project:<id>`,
 * allowed for anyone who can view that project over REST: a member of its organization.
 */
let io: Server | null = null;

const userRoom = (userId: string) => `user:${userId}`;
const projectRoom = (projectId: string) => `project:${projectId}`;

export function attachRealtime(server: HttpServer): Server {
  const appOrigin = new URL(env.CLIENT_URL).origin;
  io = new Server(server, {
    cors: { origin: env.CLIENT_URL, credentials: true },
    // CORS doesn't apply to WebSockets, and the auth cookie is sent cross-site in production, so
    // a page on another site could open a socket as the visitor. Browsers always send Origin:
    // only our own site may connect. (Server-side clients send no Origin and can't borrow a cookie.)
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      callback(null, !origin || origin === appOrigin);
    },
  });

  io.use((socket, next) => {
    const cookies = parseCookie(socket.handshake.headers.cookie ?? '');
    userFromToken(cookies[AUTH_COOKIE_NAME])
      .then((user) => {
        if (!user) return next(new Error('unauthorized'));
        socket.data.userId = String(user._id);
        next();
      })
      .catch(() => next(new Error('unauthorized')));
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId as string;
    void socket.join(userRoom(userId));
    // Projects this socket currently wants: a leave that arrives while a join is still being
    // checked must win, or the socket would be left in the old room.
    const wanted = new Set<string>();

    socket.on('project:join', async (projectId: unknown, ack?: (answer: { ok: boolean }) => void) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        if (typeof projectId !== 'string' || !isValidObjectId(projectId)) return reply({ ok: false });
        wanted.add(projectId);
        const project = await ProjectModel.findById(projectId).select('organization');
        if (!project) return reply({ ok: false });
        const member = await MembershipModel.exists({ user: userId, organization: project.organization });
        if (!member) return reply({ ok: false });
        if (!wanted.has(projectId)) return reply({ ok: false }); // left while we were checking
        await socket.join(projectRoom(projectId));
        reply({ ok: true });
      } catch (err) {
        logger.error('project:join failed:', err instanceof Error ? err.message : err);
        reply({ ok: false });
      }
    });

    socket.on('project:leave', (projectId: unknown) => {
      if (typeof projectId !== 'string') return;
      wanted.delete(projectId);
      void socket.leave(projectRoom(projectId));
    });
  });

  return io;
}

export async function closeRealtime(): Promise<void> {
  if (!io) return;
  const closing = io;
  io = null;
  await closing.close();
}

/** Sends to everyone viewing the project, except the socket that made the change. */
export function emitToProject(projectId: string, event: string, payload: object, exceptSocketId?: string | null): void {
  if (!io) return;
  const room = io.to(projectRoom(projectId));
  (exceptSocketId ? room.except(exceptSocketId) : room).emit(event, payload);
}

export function emitToUser(userId: string, event: string, payload: object): void {
  io?.to(userRoom(userId)).emit(event, payload);
}

/**
 * Drops every live connection of a user: after they lose access (removed from an organization,
 * password changed, account deleted). The app reconnects by itself, and the handshake and room
 * checks run again, so only what they may still see comes back.
 */
export function disconnectUser(userId: string): void {
  io?.in(userRoom(userId)).disconnectSockets(true);
}

/** The browser sends its socket id with each request, so its own change isn't echoed back to it. */
export function socketIdFrom(req: Request): string | null {
  const id = req.get('x-socket-id');
  return id && id.length <= 64 ? id : null;
}
