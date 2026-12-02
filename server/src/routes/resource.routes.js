import { Router } from 'express';
import {
  createResource,
  deleteResource,
  getResource,
  listResources,
  unvoteResource,
  updateResource,
  upvoteResource,
} from '../controllers/resource.controller.js';
import { addBookmark, removeBookmark } from '../controllers/bookmark.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { writeRateLimiter } from '../middleware/rateLimit.js';
import { loadRoom, requireRoomMember } from '../middleware/roomAuth.js';
import { uploadResourceFile } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import {
  createResourceSchema,
  listResourcesSchema,
  resourceIdParamSchema,
  updateResourceSchema,
} from '../validators/resource.validator.js';

const router = Router();

router.post(
  '/rooms/:roomId/resources',
  requireAuth,
  writeRateLimiter,
  uploadResourceFile,
  validate(createResourceSchema),
  loadRoom('roomId'),
  requireRoomMember(),
  createResource
);

router.get(
  '/rooms/:roomId/resources',
  requireAuth,
  validate(listResourcesSchema),
  loadRoom('roomId'),
  requireRoomMember(),
  listResources
);

router.get('/resources/:id', requireAuth, validate(resourceIdParamSchema), getResource);
router.patch(
  '/resources/:id',
  requireAuth,
  writeRateLimiter,
  validate(updateResourceSchema),
  updateResource
);
router.delete(
  '/resources/:id',
  requireAuth,
  writeRateLimiter,
  validate(resourceIdParamSchema),
  deleteResource
);

router.put(
  '/resources/:id/vote',
  requireAuth,
  writeRateLimiter,
  validate(resourceIdParamSchema),
  upvoteResource
);
router.delete(
  '/resources/:id/vote',
  requireAuth,
  writeRateLimiter,
  validate(resourceIdParamSchema),
  unvoteResource
);

router.put(
  '/resources/:id/bookmark',
  requireAuth,
  writeRateLimiter,
  validate(resourceIdParamSchema),
  addBookmark
);
router.delete(
  '/resources/:id/bookmark',
  requireAuth,
  writeRateLimiter,
  validate(resourceIdParamSchema),
  removeBookmark
);

export default router;
