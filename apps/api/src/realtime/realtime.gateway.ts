import { Injectable } from '@nestjs/common';
import { OnGatewayConnection, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { AuthService } from '../auth/auth.service';
import { AppConfig } from '../core/config';

/**
 * Tells signed-in staff that something changed. It carries no data: clients refetch through
 * the API, so permissions are checked in one place and a missed event cannot leave stale facts.
 */
@Injectable()
@WebSocketGateway({ serveClient: false })
export class Realtime implements OnGatewayConnection {
  @WebSocketServer() private readonly server?: Server;

  constructor(private readonly auth: AuthService, private readonly config: AppConfig) {}

  async handleConnection(socket: Socket) {
    const origin = socket.handshake.headers.origin;
    const name = `${this.config.sessionCookie}=`;
    const token = (socket.handshake.headers.cookie ?? '').split(/;\s*/).find((c) => c.startsWith(name))?.slice(name.length);
    const caller = token && (!origin || this.config.webOrigins.includes(origin)) ? await this.auth.verify(decodeURIComponent(token)) : null;
    if (!caller) {
      socket.disconnect(true);
      return;
    }
    // The room comes from the session, never from the client.
    await socket.join([`business:${caller.businessId}`, `session:${caller.sessionId}`]);
    // A socket must not outlive the session that opened it.
    const end = setTimeout(() => socket.disconnect(true), Math.max(0, caller.expiresAt.getTime() - Date.now()));
    end.unref();
    socket.once('disconnect', () => clearTimeout(end));
    socket.emit('ready');
  }

  /** Call only after the transaction has committed. */
  changed(businessId: string) { this.server?.to(`business:${businessId}`).emit('changed'); }
  /** Signing out also ends the live connections of those sessions. */
  signedOut(sessionIds: string[]) { for (const id of sessionIds) this.server?.in(`session:${id}`).disconnectSockets(true); }
}
