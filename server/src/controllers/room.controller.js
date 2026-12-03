import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Bookmark } from '../models/Bookmark.js';
import { Message } from '../models/Message.js';
import { Resource } from '../models/Resource.js';
import { Room } from '../models/Room.js';
import { TimerState } from '../models/TimerState.js';
import { Vote } from '../models/Vote.js';
import { AppError } from '../middleware/errorHandler.js';
import { getMemberRole } from '../middleware/roomAuth.js';
import { UPLOADS_DIR } from '../middleware/upload.js';
import { clearRoomTimeout } from '../sockets/timer.js';

function serializeRoom(room, userId) {
  const obj = typeof room.toJSON === 'function' ? room.toJSON() : { ...room };
  const isMember = Boolean(getMemberRole(room, userId));
  if (!isMember) {
    delete obj.inviteCode;
  }
  return obj;
}

export async function createRoom(req, res, next) {
  try {
    const { name, subject, description, isPrivate, allowMemberTimerControl } = req.body;

    const room = await Room.create({
      name,
      subject,
      description,
      isPrivate,
      allowMemberTimerControl,
      owner: req.user._id,
      members: [{ user: req.user._id, role: 'owner' }],
    });

    await room.populate([
      { path: 'owner', select: 'name email avatarUrl' },
      { path: 'members.user', select: 'name email avatarUrl' },
    ]);

    return res.status(201).json({ room: serializeRoom(room, req.user._id) });
  } catch (err) {
    return next(err);
  }
}

export async function listRooms(req, res, next) {
  try {
    const { q, mine, page, limit } = req.validatedQuery;
    const skip = (page - 1) * limit;

    const filter =
      mine === 'true'
        ? { 'members.user': req.user._id }
        : {
            $or: [{ isPrivate: false }, { 'members.user': req.user._id }],
          };

    if (q) {
      filter.$text = { $search: q };
    }

    const projection = q ? { score: { $meta: 'textScore' } } : {};
    const sort = q ? { score: { $meta: 'textScore' }, createdAt: -1 } : { createdAt: -1 };

    const [rooms, total] = await Promise.all([
      Room.find(filter, projection)
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .populate('owner', 'name avatarUrl'),
      Room.countDocuments(filter),
    ]);

    return res.status(200).json({
      rooms: rooms.map((r) => serializeRoom(r, req.user._id)),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function getRoom(req, res, next) {
  try {
    const { room, memberRole } = req;

    if (room.isPrivate && !memberRole) {
      return next(new AppError(403, 'FORBIDDEN', 'This room is private'));
    }

    await room.populate([
      { path: 'owner', select: 'name email avatarUrl' },
      { path: 'members.user', select: 'name email avatarUrl' },
    ]);

    return res.status(200).json({ room: serializeRoom(room, req.user._id) });
  } catch (err) {
    return next(err);
  }
}

export async function joinRoom(req, res, next) {
  try {
    const { room, memberRole } = req;

    if (memberRole) {
      return next(new AppError(409, 'ALREADY_MEMBER', 'You are already a member of this room'));
    }

    if (room.isPrivate) {
      const providedCode = req.body?.inviteCode;
      if (!providedCode || providedCode.toUpperCase() !== room.inviteCode.toUpperCase()) {
        return next(new AppError(403, 'INVALID_INVITE_CODE', 'Valid invite code required'));
      }
    }

    room.members.push({ user: req.user._id, role: 'member' });
    await room.save();

    await room.populate([
      { path: 'owner', select: 'name email avatarUrl' },
      { path: 'members.user', select: 'name email avatarUrl' },
    ]);

    return res.status(200).json({ room: serializeRoom(room, req.user._id) });
  } catch (err) {
    return next(err);
  }
}

export async function leaveRoom(req, res, next) {
  try {
    const { room, memberRole } = req;

    if (!memberRole) {
      return next(new AppError(403, 'NOT_MEMBER', 'You are not a member of this room'));
    }

    if (memberRole === 'owner') {
      return next(
        new AppError(409, 'OWNER_CANNOT_LEAVE', 'Room owner cannot leave; delete the room instead')
      );
    }

    room.members = room.members.filter((m) => String(m.user) !== String(req.user._id));
    await room.save();

    return res.status(200).json({ message: 'Left room' });
  } catch (err) {
    return next(err);
  }
}

export async function updateRoom(req, res, next) {
  try {
    const { room } = req;
    const { name, subject, description, isPrivate, allowMemberTimerControl, regenerateInviteCode } =
      req.body;

    if (name !== undefined) room.name = name;
    if (subject !== undefined) room.subject = subject;
    if (description !== undefined) room.description = description;
    if (isPrivate !== undefined) room.isPrivate = isPrivate;
    if (allowMemberTimerControl !== undefined) {
      room.allowMemberTimerControl = allowMemberTimerControl;
    }
    if (regenerateInviteCode) {
      room.inviteCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    }

    await room.save();
    await room.populate([
      { path: 'owner', select: 'name email avatarUrl' },
      { path: 'members.user', select: 'name email avatarUrl' },
    ]);

    return res.status(200).json({ room: serializeRoom(room, req.user._id) });
  } catch (err) {
    return next(err);
  }
}

export async function deleteRoom(req, res, next) {
  try {
    const roomId = req.room._id;
    clearRoomTimeout(roomId);

    const resources = await Resource.find({ room: roomId }).select('_id fileMeta.filename');
    const resourceIds = resources.map((r) => r._id);

    await Promise.all(
      resources
        .filter((r) => r.fileMeta?.filename)
        .map((r) =>
          fs.unlink(path.join(UPLOADS_DIR, path.basename(r.fileMeta.filename))).catch(() => {})
        )
    );

    await Promise.all([
      Vote.deleteMany({ resource: { $in: resourceIds } }),
      Bookmark.deleteMany({ resource: { $in: resourceIds } }),
      Resource.deleteMany({ room: roomId }),
      Message.deleteMany({ room: roomId }),
      TimerState.deleteMany({ room: roomId }),
      req.room.deleteOne(),
    ]);

    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
}
