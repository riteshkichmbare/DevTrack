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
  io = new Server(server, { cors: { origin: env.CLIENT_URL, credentials: true } });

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

    socket.on('project:join', async (projectId: unknown, ack?: (answer: { ok: boolean }) => void) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        if (typeof projectId !== 'string' || !isValidObjectId(projectId)) return reply({ ok: false });
        const project = await ProjectModel.findById(projectId).select('organization');
        if (!project) return reply({ ok: false });
        const member = await MembershipModel.exists({ user: userId, organization: project.organization });
        if (!member) return reply({ ok: false });
        await socket.join(projectRoom(projectId));
        reply({ ok: true });
      } catch (err) {
        logger.error('project:join failed:', err instanceof Error ? err.message : err);
        reply({ ok: false });
      }
    });

    socket.on('project:leave', (projectId: unknown) => {
      if (typeof projectId === 'string') void socket.leave(projectRoom(projectId));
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

/** The browser sends its socket id with each request, so its own change isn't echoed back to it. */
export function socketIdFrom(req: Request): string | null {
  const id = req.get('x-socket-id');
  return id && id.length <= 64 ? id : null;
}
