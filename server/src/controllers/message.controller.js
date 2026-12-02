import { Message } from '../models/Message.js';

export async function listRoomMessages(req, res, next) {
  try {
    const { before, limit } = req.validatedQuery;

    const filter = { room: req.room._id };
    if (before) {
      filter.createdAt = { $lt: new Date(before) };
    }

    const docs = await Message.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit + 1)
      .populate('sender', 'name avatarUrl');

    const hasMore = docs.length > limit;
    const pageDocs = hasMore ? docs.slice(0, limit) : docs;

    // Return in chronological order (oldest -> newest) for chat UI
    const messages = pageDocs.reverse();
    const nextCursor = hasMore && messages.length > 0 ? messages[0].createdAt.toISOString() : null;

    return res.status(200).json({
      messages,
      nextCursor,
      hasMore,
    });
  } catch (err) {
    return next(err);
  }
}
