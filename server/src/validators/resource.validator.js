import mongoose from 'mongoose';
import { z } from 'zod';

const objectIdString = (label = 'ID') =>
  z.string().refine((val) => mongoose.Types.ObjectId.isValid(val), `Invalid ${label}`);

function normalizeTagsInput(val) {
  if (val === undefined || val === null || val === '') return [];
  let arr;
  if (Array.isArray(val)) {
    arr = val;
  } else if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        arr = Array.isArray(parsed) ? parsed : [];
      } catch {
        arr = trimmed.split(',');
      }
    } else {
      arr = trimmed.split(',');
    }
  } else {
    return val;
  }
  const cleaned = arr
    .filter((item) => typeof item === 'string')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set(cleaned)];
}

const tagsSchema = z.preprocess(
  normalizeTagsInput,
  z.array(z.string().min(1).max(32)).max(10, 'At most 10 tags allowed')
);

const httpUrlSchema = z
  .string()
  .trim()
  .url('Invalid URL')
  .max(2000)
  .refine((u) => u.startsWith('http://') || u.startsWith('https://'), {
    message: 'URL must use http or https',
  });

export const createResourceSchema = z.object({
  params: z.object({
    roomId: objectIdString('roomId'),
  }),
  body: z
    .object({
      type: z.enum(['note', 'link', 'file']),
      title: z.string().trim().min(2, 'Title must be at least 2 characters').max(160),
      body: z.string().trim().max(10000).optional().default(''),
      url: httpUrlSchema.optional().or(z.literal('')).default(''),
      tags: tagsSchema.optional().default([]),
    })
    .strict()
    .superRefine((data, ctx) => {
      if (data.type === 'link' && !data.url) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['url'],
          message: 'URL is required for link resources',
        });
      }
      if (data.type === 'note' && !data.body) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['body'],
          message: 'Body is required for note resources',
        });
      }
    }),
});

export const listResourcesSchema = z.object({
  params: z.object({
    roomId: objectIdString('roomId'),
  }),
  query: z.object({
    tag: z.string().trim().toLowerCase().max(32).optional(),
    type: z.enum(['note', 'link', 'file']).optional(),
    sort: z.enum(['new', 'top']).default('new'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  }),
});

export const resourceIdParamSchema = z.object({
  params: z.object({
    id: objectIdString('resourceId'),
  }),
});

export const updateResourceSchema = z.object({
  params: z.object({
    id: objectIdString('resourceId'),
  }),
  body: z
    .object({
      title: z.string().trim().min(2).max(160).optional(),
      body: z.string().trim().max(10000).optional(),
      url: httpUrlSchema.optional().or(z.literal('')),
      tags: tagsSchema.optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update',
    }),
});

export const listBookmarksSchema = z.object({
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  }),
});
