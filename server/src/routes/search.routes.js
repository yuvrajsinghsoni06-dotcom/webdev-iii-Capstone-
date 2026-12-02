import { Router } from 'express';
import { searchRoomResources } from '../controllers/search.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { loadRoom, requireRoomMember } from '../middleware/roomAuth.js';
import { validate } from '../middleware/validate.js';
import { searchResourcesSchema } from '../validators/search.validator.js';

const router = Router();

router.get(
  '/rooms/:roomId/search',
  requireAuth,
  validate(searchResourcesSchema),
  loadRoom('roomId'),
  requireRoomMember(),
  searchRoomResources
);

export default router;
