import { Bookmark } from '../models/Bookmark.js';
import { Resource } from '../models/Resource.js';
import { Room } from '../models/Room.js';
import { AppError } from '../middleware/errorHandler.js';
import { getMemberRole } from '../middleware/roomAuth.js';

async function ensureResourceMember(resourceId, userId) {
  const resource = await Resource.findById(resourceId);
  if (!resource) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Resource not found');
  }
  const room = await Room.findById(resource.room);
  if (!room || !getMemberRole(room, userId)) {
    throw new AppError(403, 'FORBIDDEN', 'You must be a member of this room');
  }
  return resource;
}

export async function addBookmark(req, res, next) {
  try {
    const resource = await ensureResourceMember(req.validatedParams.id, req.user._id);

    await Bookmark.updateOne(
      { user: req.user._id, resource: resource._id },
      { $setOnInsert: { user: req.user._id, resource: resource._id } },
      { upsert: true }
    );

    return res.status(200).json({ isBookmarked: true });
  } catch (err) {
    return next(err);
  }
}

export async function removeBookmark(req, res, next) {
  try {
    const resource = await ensureResourceMember(req.validatedParams.id, req.user._id);

    await Bookmark.deleteOne({ user: req.user._id, resource: resource._id });

    return res.status(200).json({ isBookmarked: false });
  } catch (err) {
    return next(err);
  }
}

export async function listMyBookmarks(req, res, next) {
  try {
    const { page, limit } = req.validatedQuery;
    const skip = (page - 1) * limit;

    const [bookmarks, total] = await Promise.all([
      Bookmark.find({ user: req.user._id })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate({
          path: 'resource',
          populate: [
            { path: 'author', select: 'name avatarUrl' },
            { path: 'room', select: 'name subject' },
          ],
        }),
      Bookmark.countDocuments({ user: req.user._id }),
    ]);

    return res.status(200).json({
      bookmarks: bookmarks.filter((b) => b.resource !== null),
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
