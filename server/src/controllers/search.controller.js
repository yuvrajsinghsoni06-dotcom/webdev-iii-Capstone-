import { Resource } from '../models/Resource.js';
import { attachUserFlags } from './resource.controller.js';

export async function searchRoomResources(req, res, next) {
  try {
    const { q, tags, type, sort, page, limit } = req.validatedQuery;
    const skip = (page - 1) * limit;

    const filter = { room: req.room._id };

    if (q) {
      filter.$text = { $search: q };
    }
    if (tags && tags.length > 0) {
      filter.tags = { $all: tags };
    }
    if (type) {
      filter.type = type;
    }

    const effectiveSort = sort || (q ? 'relevance' : 'new');
    const projection = q ? { score: { $meta: 'textScore' } } : {};

    let sortSpec;
    if (effectiveSort === 'relevance' && q) {
      sortSpec = { score: { $meta: 'textScore' }, createdAt: -1 };
    } else if (effectiveSort === 'top') {
      sortSpec = { voteCount: -1, createdAt: -1 };
    } else {
      sortSpec = { createdAt: -1 };
    }

    const [resources, total] = await Promise.all([
      Resource.find(filter, projection)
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
