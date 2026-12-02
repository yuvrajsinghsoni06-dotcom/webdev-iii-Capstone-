import fs from 'node:fs/promises';
import path from 'node:path';
import { Bookmark } from '../models/Bookmark.js';
import { Resource } from '../models/Resource.js';
import { Room } from '../models/Room.js';
import { Vote } from '../models/Vote.js';
import { AppError } from '../middleware/errorHandler.js';
import { getMemberRole } from '../middleware/roomAuth.js';
import { UPLOADS_DIR } from '../middleware/upload.js';

async function safeUnlink(filename) {
  if (!filename) return;
  try {
    await fs.unlink(path.join(UPLOADS_DIR, path.basename(filename)));
  } catch {
    // Ignore missing file on cleanup
  }
}

export async function attachUserFlags(resources, userId) {
  if (resources.length === 0) return [];
  const ids = resources.map((r) => r._id);
  const [votes, bookmarks] = await Promise.all([
    Vote.find({ user: userId, resource: { $in: ids } }).select('resource'),
    Bookmark.find({ user: userId, resource: { $in: ids } }).select('resource'),
  ]);
  const votedSet = new Set(votes.map((v) => String(v.resource)));
  const bookmarkedSet = new Set(bookmarks.map((b) => String(b.resource)));

  return resources.map((r) => {
    const obj = typeof r.toJSON === 'function' ? r.toJSON() : { ...r };
    obj.hasVoted = votedSet.has(String(r._id));
    obj.isBookmarked = bookmarkedSet.has(String(r._id));
    return obj;
  });
}

async function loadResourceWithMembership(resourceId, userId) {
  const resource = await Resource.findById(resourceId);
  if (!resource) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Resource not found');
  }
  const room = await Room.findById(resource.room);
  if (!room) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Parent room not found');
  }
  const role = getMemberRole(room, userId);
  if (!role) {
    throw new AppError(403, 'FORBIDDEN', 'You must be a member of this room');
  }
  return { resource, room, role };
}

export async function createResource(req, res, next) {
  try {
    const { type, title, body, url, tags } = req.body;

    if (type === 'file' && !req.file) {
      return next(new AppError(400, 'FILE_REQUIRED', 'A file upload is required for type "file"'));
    }

    if (type !== 'file' && req.file) {
      await safeUnlink(req.file.filename);
    }

    const fileMeta =
      type === 'file' && req.file
        ? {
            originalName: req.file.originalname,
            filename: req.file.filename,
            mimeType: req.file.mimetype,
            size: req.file.size,
            url: `/uploads/${req.file.filename}`,
          }
        : undefined;

    const resource = await Resource.create({
      room: req.room._id,
      author: req.user._id,
      type,
      title,
      body,
      url: type === 'link' ? url : '',
      fileMeta,
      tags,
    });

    await resource.populate('author', 'name email avatarUrl');
    const [enriched] = await attachUserFlags([resource], req.user._id);

    return res.status(201).json({ resource: enriched });
  } catch (err) {
    if (req.file) {
      await safeUnlink(req.file.filename);
    }
    return next(err);
  }
}

export async function listResources(req, res, next) {
  try {
    const { tag, type, sort, page, limit } = req.validatedQuery;
    const skip = (page - 1) * limit;

    const filter = { room: req.room._id };
    if (tag) filter.tags = tag;
    if (type) filter.type = type;

    const sortSpec = sort === 'top' ? { voteCount: -1, createdAt: -1 } : { createdAt: -1 };

    const [resources, total] = await Promise.all([
      Resource.find(filter)
        .sort(sortSpec)
        .skip(skip)
        .limit(limit)
        .populate('author', 'name avatarUrl'),
      Resource.countDocuments(filter),
    ]);

    const enriched = await attachUserFlags(resources, req.user._id);

    return res.status(200).json({
      resources: enriched,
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

export async function getResource(req, res, next) {
  try {
    const resourceId = req.validatedParams.id;
    const { resource } = await loadResourceWithMembership(resourceId, req.user._id);
    await resource.populate('author', 'name email avatarUrl');
    const [enriched] = await attachUserFlags([resource], req.user._id);

    return res.status(200).json({ resource: enriched });
  } catch (err) {
    return next(err);
  }
}

export async function updateResource(req, res, next) {
  try {
    const resourceId = req.validatedParams.id;
    const { resource, role } = await loadResourceWithMembership(resourceId, req.user._id);

    const isAuthor = String(resource.author) === String(req.user._id);
    const isMod = role === 'owner' || role === 'moderator';
    if (!isAuthor && !isMod) {
      return next(new AppError(403, 'FORBIDDEN', 'Only the author or a moderator can edit this'));
    }

    const { title, body, url, tags } = req.body;
    if (title !== undefined) resource.title = title;
    if (body !== undefined) resource.body = body;
    if (url !== undefined && resource.type === 'link') resource.url = url;
    if (tags !== undefined) resource.tags = tags;

    await resource.save();
    await resource.populate('author', 'name email avatarUrl');
    const [enriched] = await attachUserFlags([resource], req.user._id);

    return res.status(200).json({ resource: enriched });
  } catch (err) {
    return next(err);
  }
}

export async function deleteResource(req, res, next) {
  try {
    const resourceId = req.validatedParams.id;
    const { resource, role } = await loadResourceWithMembership(resourceId, req.user._id);

    const isAuthor = String(resource.author) === String(req.user._id);
    const isMod = role === 'owner' || role === 'moderator';
    if (!isAuthor && !isMod) {
      return next(new AppError(403, 'FORBIDDEN', 'Only the author or a moderator can delete this'));
    }

    if (resource.fileMeta?.filename) {
      await safeUnlink(resource.fileMeta.filename);
    }

    await Promise.all([
      Vote.deleteMany({ resource: resource._id }),
      Bookmark.deleteMany({ resource: resource._id }),
      resource.deleteOne(),
    ]);

    return res.status(204).send();
  } catch (err) {
    return next(err);
  }
}

export async function upvoteResource(req, res, next) {
  try {
    const resourceId = req.validatedParams.id;
    const { resource } = await loadResourceWithMembership(resourceId, req.user._id);

    const result = await Vote.updateOne(
      { resource: resource._id, user: req.user._id },
      { $setOnInsert: { resource: resource._id, user: req.user._id, value: 1 } },
      { upsert: true }
    );

    let voteCount = resource.voteCount;
    if (result.upsertedCount === 1) {
      const updated = await Resource.findByIdAndUpdate(
        resource._id,
        { $inc: { voteCount: 1 } },
        { returnDocument: 'after' }
      );
      voteCount = updated.voteCount;
    }

    return res.status(200).json({ voteCount, hasVoted: true });
  } catch (err) {
    return next(err);
  }
}

export async function unvoteResource(req, res, next) {
  try {
    const resourceId = req.validatedParams.id;
    const { resource } = await loadResourceWithMembership(resourceId, req.user._id);

    const deleted = await Vote.findOneAndDelete({
      resource: resource._id,
      user: req.user._id,
    });

    let voteCount = resource.voteCount;
    if (deleted) {
      const updated = await Resource.findOneAndUpdate(
        { _id: resource._id, voteCount: { $gt: 0 } },
        { $inc: { voteCount: -1 } },
        { returnDocument: 'after' }
      );
      voteCount = updated ? updated.voteCount : 0;
    }

    return res.status(200).json({ voteCount, hasVoted: false });
  } catch (err) {
    return next(err);
  }
}
