import { Router } from 'express';
import { listRoomMessages } from '../controllers/message.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { loadRoom, requireRoomMember } from '../middleware/roomAuth.js';
import { validate } from '../middleware/validate.js';
import { listMessagesSchema } from '../validators/message.validator.js';

const router = Router();

router.get(
  '/rooms/:roomId/messages',
  requireAuth,
  validate(listMessagesSchema),
  loadRoom('roomId'),
  requireRoomMember(),
  listRoomMessages
);

export default router;
