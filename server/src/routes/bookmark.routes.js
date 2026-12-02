import { Router } from 'express';
import { listMyBookmarks } from '../controllers/bookmark.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { listBookmarksSchema } from '../validators/resource.validator.js';

const router = Router();

router.use(requireAuth);

router.get('/bookmarks', validate(listBookmarksSchema), listMyBookmarks);

export default router;
