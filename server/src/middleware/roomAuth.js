import { Room } from '../models/Room.js';
import { AppError } from './errorHandler.js';

export function getMemberRole(room, userId) {
  const uid = String(userId);
  const member = room.members.find((m) => String(m.user?._id || m.user) === uid);
  return member ? member.role : null;
}

export function loadRoom(paramName = 'id') {
  return async (req, _res, next) => {
    try {
      const roomId = req.validatedParams?.[paramName] || req.params[paramName];
      const room = await Room.findById(roomId);
      if (!room) {
        return next(new AppError(404, 'ROOM_NOT_FOUND', 'Room not found'));
      }
      req.room = room;
      req.memberRole = getMemberRole(room, req.user._id);
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export function requireRoomMember(allowedRoles = ['owner', 'moderator', 'member']) {
  return (req, _res, next) => {
    if (!req.memberRole) {
      return next(new AppError(403, 'FORBIDDEN', 'You must be a member of this room'));
    }
    if (!allowedRoles.includes(req.memberRole)) {
      return next(new AppError(403, 'FORBIDDEN', 'Insufficient room permissions'));
    }
    return next();
  };
}
