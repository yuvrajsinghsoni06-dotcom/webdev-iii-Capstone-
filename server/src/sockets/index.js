import mongoose from 'mongoose';
import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { Room } from '../models/Room.js';
import { User } from '../models/User.js';
import { getMemberRole } from '../middleware/roomAuth.js';
import { verifyAccessToken } from '../utils/jwt.js';
import {
  addPresence,
  getRoomPresence,
  removePresence,
  removeSocketFromAllRooms,
} from './presence.js';
import { registerChatHandlers } from './chat.js';
import { getRoomTimerStatePayload, registerTimerHandlers } from './timer.js';

function extractSocketToken(socket) {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === 'string' && authToken.trim()) {
    return authToken.trim();
  }
  const header = socket.handshake.headers?.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    return header.slice('Bearer '.length).trim();
  }
  return null;
}

export function initSocketServer(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: env.CLIENT_ORIGIN,
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const token = extractSocketToken(socket);
      if (!token) {
        return next(new Error('UNAUTHORIZED'));
      }
      const payload = verifyAccessToken(token);
      const user = await User.findById(payload.sub);
      if (!user) {
        return next(new Error('UNAUTHORIZED'));
      }
      socket.data.user = {
        _id: String(user._id),
        name: user.name,
        email: user.email,
        avatarUrl: user.avatarUrl || '',
      };
      return next();
    } catch {
      return next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    registerChatHandlers(io, socket);
    registerTimerHandlers(io, socket);

    socket.on('room:join', async (payload, ack) => {
      const respond = typeof ack === 'function' ? ack : () => {};
      try {
        const roomId = typeof payload === 'string' ? payload : payload?.roomId;
        if (!roomId || !mongoose.Types.ObjectId.isValid(roomId)) {
          return respond({
            ok: false,
            error: { code: 'VALIDATION_ERROR', message: 'Invalid roomId' },
          });
        }

        const room = await Room.findById(roomId);
        if (!room) {
          return respond({
            ok: false,
            error: { code: 'ROOM_NOT_FOUND', message: 'Room not found' },
          });
        }

        const role = getMemberRole(room, user._id);
        if (!role) {
          return respond({
            ok: false,
            error: { code: 'FORBIDDEN', message: 'You must be a member of this room' },
          });
        }

        await socket.join(roomId);
        const changed = addPresence(roomId, user, socket.id);
        const onlineUsers = getRoomPresence(roomId);

        if (changed) {
          io.to(roomId).emit('presence:update', { roomId, onlineUsers });
        }

        const timerState = await getRoomTimerStatePayload(roomId);
        socket.emit('timer:state', timerState);

        return respond({ ok: true, roomId, onlineUsers, timerState });
      } catch {
        return respond({
          ok: false,
          error: { code: 'INTERNAL_ERROR', message: 'Failed to join room' },
        });
      }
    });

    socket.on('room:leave', async (payload, ack) => {
      const respond = typeof ack === 'function' ? ack : () => {};
      const roomId = typeof payload === 'string' ? payload : payload?.roomId;
      if (!roomId || !mongoose.Types.ObjectId.isValid(roomId)) {
        return respond({ ok: false });
      }

      await socket.leave(roomId);
      const changed = removePresence(roomId, user._id, socket.id);
      if (changed) {
        io.to(roomId).emit('presence:update', {
          roomId,
          onlineUsers: getRoomPresence(roomId),
        });
      }
      return respond({ ok: true });
    });

    socket.on('disconnect', () => {
      const changedRooms = removeSocketFromAllRooms(socket.id, user._id);
      for (const roomId of changedRooms) {
        io.to(roomId).emit('presence:update', {
          roomId,
          onlineUsers: getRoomPresence(roomId),
        });
      }
    });
  });

  return io;
}
