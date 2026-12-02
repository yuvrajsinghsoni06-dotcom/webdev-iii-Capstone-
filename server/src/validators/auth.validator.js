import { z } from 'zod';

export const registerSchema = z.object({
  body: z
    .object({
      name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
      email: z.string().trim().email('Invalid email address').max(254).toLowerCase(),
      password: z
        .string()
        .min(8, 'Password must be at least 8 characters')
        .max(128, 'Password must be at most 128 characters'),
      avatarUrl: z.string().trim().url('Invalid avatar URL').max(500).optional().or(z.literal('')),
    })
    .strict(),
});

export const loginSchema = z.object({
  body: z
    .object({
      email: z.string().trim().email('Invalid email address').max(254).toLowerCase(),
      password: z.string().min(1, 'Password is required').max(128),
    })
    .strict(),
});
