import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z.string().min(1).optional(),
  CLIENT_ORIGIN: z.string().url().default('http://localhost:5173'),
  JWT_ACCESS_SECRET: z.string().min(16).optional(),
  JWT_REFRESH_SECRET: z.string().min(16).optional(),
  JWT_ACCESS_EXPIRES_IN: z.string().min(1).default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().min(1).default('7d'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const data = parsed.data;

if (data.NODE_ENV === 'production') {
  const missing = [];
  if (!data.MONGODB_URI) missing.push('MONGODB_URI');
  if (!data.JWT_ACCESS_SECRET) missing.push('JWT_ACCESS_SECRET');
  if (!data.JWT_REFRESH_SECRET) missing.push('JWT_REFRESH_SECRET');
  if (missing.length > 0) {
    console.error(`Missing required production env vars: ${missing.join(', ')}`);
    process.exit(1);
  }
}

export const env = {
  ...data,
  MONGODB_URI: data.MONGODB_URI || 'mongodb://127.0.0.1:27017/studyhub',
  JWT_ACCESS_SECRET: data.JWT_ACCESS_SECRET || 'dev-only-access-secret-not-for-prod',
  JWT_REFRESH_SECRET: data.JWT_REFRESH_SECRET || 'dev-only-refresh-secret-not-for-prod',
  BCRYPT_ROUNDS: data.NODE_ENV === 'test' ? Math.min(data.BCRYPT_ROUNDS, 6) : data.BCRYPT_ROUNDS,
};
