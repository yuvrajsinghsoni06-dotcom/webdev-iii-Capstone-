import mongoose from 'mongoose';
import { z } from 'zod';

const objectIdString = z
  .string()
  .refine((val) => mongoose.Types.ObjectId.isValid(val), 'Invalid roomId');

function parseTagsQuery(val) {
  if (!val || typeof val !== 'string') return [];
  return [
    ...new Set(
      val
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
    ),
  ];
}

export const searchResourcesSchema = z.object({
  params: z.object({
    roomId: objectIdString,
  }),
  query: z
    .object({
      q: z.string().trim().max(200).optional(),
      tags: z.preprocess(parseTagsQuery, z.array(z.string().max(32)).max(10)).optional(),
      type: z.enum(['note', 'link', 'file']).optional(),
      sort: z.enum(['relevance', 'new', 'top']).optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(20),
    })
    .refine((data) => Boolean(data.q) || (data.tags && data.tags.length > 0), {
      message: 'Provide at least a search query (q) or tags',
    }),
});
