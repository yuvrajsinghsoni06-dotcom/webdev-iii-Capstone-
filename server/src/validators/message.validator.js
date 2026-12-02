import mongoose from 'mongoose';
import { z } from 'zod';

const objectIdString = z
  .string()
  .refine((val) => mongoose.Types.ObjectId.isValid(val), 'Invalid roomId');

export const listMessagesSchema = z.object({
  params: z.object({
    roomId: objectIdString,
  }),
  query: z.object({
    before: z
      .string()
      .trim()
      .refine((val) => !Number.isNaN(Date.parse(val)), 'Invalid before cursor timestamp')
      .optional(),
    limit: z.coerce.number().int().min(1).max(50).default(30),
  }),
});

export const chatSendSchema = z.object({
  roomId: objectIdString,
  content: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(2000, 'Message cannot exceed 2000 characters'),
});

export const chatTypingSchema = z.object({
  roomId: objectIdString,
  isTyping: z.boolean(),
});
