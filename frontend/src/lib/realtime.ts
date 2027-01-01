import { io, type Socket } from 'socket.io-client';

/**
 * One Socket.IO connection per tab, for live updates. It authenticates with the same cookie as
 * the API. If it can't connect, nothing breaks: the app keeps working over plain requests.
 */
let socket: Socket | null = null;

const mocksEnabled = import.meta.env.DEV && import.meta.env.VITE_ENABLE_MOCKS === 'true';

/** The API's origin: VITE_API_URL in production (another domain), this page's origin in dev (Vite proxies). */
function apiOrigin(): string {
  const url = import.meta.env.VITE_API_URL as string | undefined;
  return url ? new URL(url).origin : window.location.origin;
}

export function getSocket(): Socket | null {
  if (mocksEnabled) return null;
  if (!socket) {
    const created = io(apiOrigin(), { withCredentials: true, autoConnect: false, transports: ['websocket', 'polling'] });
    // The server drops us when our access changes (removed from an organization, password
    // changed). Reconnect: the handshake and room checks run again with the current cookie.
    created.on('disconnect', (reason) => {
      if (reason === 'io server disconnect') created.connect();
    });
    socket = created;
  }
  return socket;
}

/** On logout, login, or leaving the app: the next getSocket() opens a fresh connection with the new user's cookie. */
export function disconnectSocket(): void {
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
}

/** Sent with every API request so the server doesn't echo our own changes back to us. */
export function currentSocketId(): string | undefined {
  return socket?.connected ? socket.id : undefined;
}
