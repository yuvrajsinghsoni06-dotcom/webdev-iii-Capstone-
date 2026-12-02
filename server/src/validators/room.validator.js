import mongoose from 'mongoose';
import { z } from 'zod';

const objectIdString = z
  .string()
  .refine((val) => mongoose.Types.ObjectId.isValid(val), 'Invalid room ID');

export const createRoomSchema = z.object({
  body: z
    .object({
      name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
      subject: z.string().trim().min(2, 'Subject must be at least 2 characters').max(80),
      description: z.string().trim().max(500).optional().default(''),
      isPrivate: z.boolean().optional().default(false),
      allowMemberTimerControl: z.boolean().optional().default(false),
    })
    .strict(),
});

export const listRoomsSchema = z.object({
  query: z.object({
    q: z.string().trim().max(100).optional(),
    mine: z.enum(['true', 'false']).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  }),
});

export const roomIdParamSchema = z.object({
  params: z.object({
    id: objectIdString,
  }),
});

export const joinRoomSchema = z.object({
  params: z.object({
    id: objectIdString,
  }),
  body: z
    .object({
      inviteCode: z.string().trim().min(1).max(32).optional(),
    })
    .strict()
    .optional()
    .default({}),
});

export const updateRoomSchema = z.object({
  params: z.object({
    id: objectIdString,
  }),
  body: z
    .object({
      name: z.string().trim().min(2).max(100).optional(),
      subject: z.string().trim().min(2).max(80).optional(),
      description: z.string().trim().max(500).optional(),
      isPrivate: z.boolean().optional(),
      allowMemberTimerControl: z.boolean().optional(),
      regenerateInviteCode: z.boolean().optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update',
    }),
});
