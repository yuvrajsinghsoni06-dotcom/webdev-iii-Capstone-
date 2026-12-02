import { Router } from 'express';
import {
  createRoom,
  deleteRoom,
  getRoom,
  joinRoom,
  leaveRoom,
  listRooms,
  updateRoom,
} from '../controllers/room.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { writeRateLimiter } from '../middleware/rateLimit.js';
import { loadRoom, requireRoomMember } from '../middleware/roomAuth.js';
import { validate } from '../middleware/validate.js';
import {
  createRoomSchema,
  joinRoomSchema,
  listRoomsSchema,
  roomIdParamSchema,
  updateRoomSchema,
} from '../validators/room.validator.js';

const router = Router();

router.use(requireAuth);

router.post('/', writeRateLimiter, validate(createRoomSchema), createRoom);
router.get('/', validate(listRoomsSchema), listRooms);
router.get('/:id', validate(roomIdParamSchema), loadRoom('id'), getRoom);
router.post('/:id/join', writeRateLimiter, validate(joinRoomSchema), loadRoom('id'), joinRoom);
router.post('/:id/leave', writeRateLimiter, validate(roomIdParamSchema), loadRoom('id'), leaveRoom);
router.patch(
  '/:id',
  writeRateLimiter,
  validate(updateRoomSchema),
  loadRoom('id'),
  requireRoomMember(['owner', 'moderator']),
  updateRoom
);
router.delete(
  '/:id',
  writeRateLimiter,
  validate(roomIdParamSchema),
  loadRoom('id'),
  requireRoomMember(['owner']),
  deleteRoom
);

export default router;
